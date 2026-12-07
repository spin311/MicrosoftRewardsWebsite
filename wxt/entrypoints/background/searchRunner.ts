import { browser } from 'wxt/browser';
import { storage } from '#imports';
import { getRndInteger } from '@/entrypoints/utils/helpers';
import { buildSearchQuery, buildSearchUrl, nextDelayMs, shouldOpenMore, toInt } from '@/entrypoints/utils/search';
import { getStorageItem, getStorageItems, setStorageItem, setStorageItems } from '@/entrypoints/hooks/useStorage';
import { StorageValues } from '@/entrypoints/enums/storageValues';
import { DEFAULTS } from '@/entrypoints/utils/settings';
import { clearBadge, setSearchCountBadge } from '@/entrypoints/utils/browserAction';
import { COMPLETED_RUNS_KEY } from '@/entrypoints/utils/reviewPrompt';
import { trackTab, untrackTab } from './tabCleanup';

const ALARM_NAME = 'openTabAlarm';
// A search tab closes `closeTime` after it finishes loading, so the durable
// cleanup deadline has to allow for the load on top of that — a slow page must
// not be swept away before its search has had a chance to register.
const SEARCH_TAB_LOAD_ALLOWANCE_MS = 60000;

// Chrome silently clamps any alarm shorter than this to 30s, so a gap the user
// configured below it cannot be expressed as an alarm at all.
const ALARM_MIN_DELAY_MS = 30000;

// Bumped by every stop. A step notes the value it was scheduled or started under
// and does nothing more once it has changed. Clearing the alarm alone does not
// reach a short gap's pending timer or a step already opening its tab, and those
// carried the run on after Stop (#63). Both live in this same worker, so memory
// is enough.
let runGeneration = 0;

function hasStoppedSince(generation: number): boolean {
    return generation !== runGeneration;
}

// Opens tab #1 immediately (currentSearch = 1), then schedules the rest.
export async function startSearches(searchTimeout: number, searches: number, closeTimeSeconds: number): Promise<void> {
    const generation = runGeneration;
    await openSearchTab(closeTimeSeconds * 1000);
    await afterTabOpened(1, searches, searchTimeout, generation);
}

export async function handleAlarmStep(alarm: { name: string }): Promise<void> {
    if (alarm.name !== ALARM_NAME) return;
    await runStep(runGeneration);
}

async function runStep(generation: number): Promise<void> {
    const s = await getStorageItems(['searches', 'timeout', 'closeTime', 'currentSearch', 'active'], StorageValues.SYNC);
    if (hasStoppedSince(generation)) return;
    const searches = toInt(s.searches, DEFAULTS.searches);
    const searchTimeout = toInt(s.timeout, DEFAULTS.timeout);
    const closeTimeMs = toInt(s.closeTime, DEFAULTS.closeTime) * 1000;
    const opened = toInt(s.currentSearch, searches);
    const isSearchesEnabled = s.active ?? DEFAULTS.active;

    // Alarms outlive the setting that created them (they survive a browser
    // restart), so re-check the toggle every step: with "Daily searches" off,
    // a leftover alarm must not keep opening Bing tabs.
    if (!isSearchesEnabled || !shouldOpenMore(opened, searches)) {
        await stopSearches();
        return;
    }
    await openSearchTab(closeTimeMs);
    await afterTabOpened(opened + 1, searches, searchTimeout, generation);
}

// Checked again after each wait, since Stop can come during any of them.
async function afterTabOpened(opened: number, searches: number, searchTimeout: number, generation: number): Promise<void> {
    if (hasStoppedSince(generation)) return;
    await recordProgress(opened);
    if (hasStoppedSince(generation)) return;
    if (shouldOpenMore(opened, searches)) {
        scheduleNextStep(searchTimeout);
    } else {
        await finishRun();
    }
}

// Waits out the gap before the next search, then runs the step.
//
// A gap of 30s or more is left to the alarm: durable, and the only thing that
// survives the service worker being torn down. A shorter gap also needs an
// in-worker timer, because Chrome rounds a sub-30s alarm up to 30s — which used
// to make every setting under 20s behave as 30s. The timer does not outlive a
// teardown, so the alarm is still armed at that 30s minimum as a backstop: worst
// case the run resumes ~30s late instead of stalling for good.
//
// Whichever path fires first re-schedules under the same alarm name, and
// creating an alarm replaces the pending one, so a step never runs twice.
function scheduleNextStep(searchTimeout: number): void {
    const delayMs = nextDelayMs(searchTimeout);
    browser.alarms.create(ALARM_NAME, { delayInMinutes: Math.max(delayMs, ALARM_MIN_DELAY_MS) / 60000 });
    if (delayMs < ALARM_MIN_DELAY_MS) {
        const generation = runGeneration;
        setTimeout(() => void runStep(generation), delayMs);
    }
}

// A run that opened its last search tab. Counted for the popup's review prompt;
// aborted runs (toggle off, Stop button, restart) go through stopSearches alone.
async function finishRun(): Promise<void> {
    const completed = toInt(await getStorageItem<number>(COMPLETED_RUNS_KEY), 0);
    await setStorageItem(COMPLETED_RUNS_KEY, completed + 1);
    await stopSearches();
}

export async function stopSearches(): Promise<void> {
    runGeneration += 1;
    // Before anything that waits: an alarm firing in the meantime would start a
    // step under the new generation, which no check here would catch.
    // Only this run's alarm: clearAll() also wiped the tab-cleanup sweep, which
    // left every tab the run had opened on screen for good.
    await browser.alarms.clear(ALARM_NAME);
    await setStorageItem('isSearching', false, StorageValues.SYNC);
    clearBadge();
}

// Turning "Daily searches" off has to stop a run that is already in flight —
// waiting for the next alarm would leave the popup claiming to be searching.
// Watching storage (rather than reacting to a popup message) also covers the
// toggle being synced from another device.
export function watchSearchesToggle(): void {
    storage.watch<boolean>('sync:active', (isEnabled) => {
        if (isEnabled === false) void stopSearches();
    });
}

// `currentSearch` is the number of search tabs opened in this run; the popup and
// the toolbar badge both read it, so every step must persist it — including the
// last one, or the popup would freeze one short of the total. `isSearching` is
// re-affirmed here (not only at the start) so a run that outlives a service
// worker restart still reports itself as running.
async function recordProgress(opened: number): Promise<void> {
    await setStorageItems({ currentSearch: opened, isSearching: true }, StorageValues.SYNC);
    setSearchCountBadge(opened);
}

// The marAuto marker tells the bing-result content script this tab was opened
// by the extension, so it may open the first organic result. It's only added
// when the user enabled "Open first result in search tabs"; manual Bing
// searches (and tabs opened with the option off) lack the marker and are left
// untouched.
async function openSearchTab(closeTimeMs: number): Promise<void> {
    const openFirstResult = await getStorageItem<boolean>('openFirstResult', StorageValues.SYNC);
    const query = buildSearchUrl(buildSearchQuery());
    const url = openFirstResult ? `${query}&marAuto=1` : query;
    await openAndClose(url, closeTimeMs + getRndInteger(0, 1000));
}

async function openAndClose(url: string, closeTimeMs: number): Promise<void> {
    const tab = await browser.tabs.create({ url, active: false });
    const tabId = tab.id!;
    // Backstop for the close below, whose timer and listener are both lost when
    // the service worker is torn down.
    await trackTab(tabId, closeTimeMs + SEARCH_TAB_LOAD_ALLOWANCE_MS);
    function listener(updatedId: number, changeInfo: { status?: string }): void {
        if (updatedId === tabId && changeInfo.status === 'complete') {
            browser.tabs.onUpdated.removeListener(listener);
            waitAndClose(tabId, closeTimeMs);
        }
    }
    browser.tabs.onUpdated.addListener(listener);
}

function waitAndClose(id: number, closeTimeMs: number): void {
    const timeout = closeTimeMs <= 0 ? 500 : closeTimeMs;
    setTimeout(() => void closeTab(id), Math.max(timeout - 500, 0) + getRndInteger(0, 1000));
}

async function closeTab(id: number): Promise<void> {
    await browser.tabs.get(id).then(() => browser.tabs.remove(id)).catch(() => {});
    await untrackTab(id);
}
