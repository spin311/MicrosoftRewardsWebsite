import { storage } from '#imports';
import { browser } from 'wxt/browser';
import { getStorageItem, getStorageItems, setStorageItem, setStorageItems } from '@/entrypoints/hooks/useStorage';
import { StorageValues } from '@/entrypoints/enums/storageValues';
import { toInt } from '@/entrypoints/utils/search';
import { DEFAULTS } from '@/entrypoints/utils/settings';
import { setBadgeText } from '@/entrypoints/utils/browserAction';
import { t, uiLocale } from '@/entrypoints/utils/i18n';
import { buildUninstallUrl, detectBrowser, todayUtc } from '@/entrypoints/utils/lifecycleUrls';
import { withSiteLanguage } from '@/entrypoints/utils/siteLanguage';
import { openDailyRewards } from './dailyRewards';
import { startSearches, stopSearches } from './searchRunner';
import { clearTrackedTabs } from './tabCleanup';
import { isAutoRunWindowValid, isWithinAutoRunWindow, nextAutoRunWindowStart } from '@/entrypoints/utils/autoRunWindow';

const WEBSITE_URL = 'https://svitspindler.com/microsoft-automatic-rewards?welcome=1';
const EXTENSION_NAME = 'Microsoft Automatic Rewards';
const INSTALLED_ON_KEY = 'installedOn';

const DAILY_CHECK_ALARM = 'dailyCheck';
// onStartup only fires when the browser actually launches, so a long-lived
// session that never restarts across a day boundary used to miss the
// once-per-day gate below (checkLastOpened) entirely. This alarm re-runs that
// gate periodically so the day rollover is caught without needing a restart.
const DAILY_CHECK_PERIOD_MINUTES = 360;

// When runRewards last started something (local area). Compared with when this
// worker started, it tells a run begun in this session from one left over from
// before a browser restart.
const RUN_STARTED_AT_KEY = 'runStartedAt';
const WORKER_STARTED_AT = Date.now();

// The startup handler and the daily-check alarm both run the once-a-day check,
// and on a morning start Chrome can deliver both together: the alarm came due
// while the browser was closed. Each waits for the one before it to finish, so
// the second sees today's date and the run happens once.
let dailyQueue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
    const result = dailyQueue.then(task, task);
    dailyQueue = result.catch(() => {});
    return result;
}

// Runs whatever the user has enabled: the dashboard visit if "Daily set" or
// "Claim points" is on, and the Bing searches if "Daily searches" is on. Both
// the automatic daily trigger and the popup's "Get rewards" button call this, so
// the button respects the same toggles rather than forcing either run.
export async function runRewards(): Promise<void> {
    const s = await getStorageItems(
        ['searches', 'timeout', 'closeTime', 'active', 'autoDaily', 'claimPoints'],
        StorageValues.SYNC
    );
    const searchTimeout = toInt(s.timeout, DEFAULTS.timeout);
    const searches = toInt(s.searches, DEFAULTS.searches);
    const closeTime = toInt(s.closeTime, DEFAULTS.closeTime);
    const isDailySetEnabled = s.autoDaily ?? DEFAULTS.autoDaily;
    const isClaimEnabled = s.claimPoints ?? DEFAULTS.claimPoints;
    const isSearchesEnabled = s.active ?? DEFAULTS.active;

    // The dashboard visit is deliberately NOT awaited: the two runs are
    // independent. Awaiting it used to serialise the searches behind the
    // dashboard tab reporting "complete", so a dashboard closed by the user,
    // removed by our own safety timer, or lost to a torn-down service worker
    // meant not a single search ran that day. One tab covers both dashboard
    // jobs — two would fight over the foreground, and the SPA only renders while
    // it is visible.
    const isStartingAnything = isDailySetEnabled || isClaimEnabled || (isSearchesEnabled && searches > 0);
    if (isStartingAnything) await setStorageItem(RUN_STARTED_AT_KEY, Date.now());
    if (isDailySetEnabled || isClaimEnabled) {
        void openDailyRewards({
            doDailySet: isDailySetEnabled,
            doClaim: isClaimEnabled,
        }).catch(() => {});
    }
    if (isSearchesEnabled && searches > 0) {
        await startSearches(searchTimeout, searches, closeTime);
    }
}

export function checkLastOpened(): Promise<void> {
    return oneAtATime(runIfNewDay);
}

async function runIfNewDay(): Promise<void> {
    const now = new Date();
    const s = await getStorageItems(['lastOpened', 'autoRun', 'autoRunStart', 'autoRunEnd'], StorageValues.SYNC);
    if (!(s.autoRun ?? DEFAULTS.autoRun) || isSameLocalDay(s.lastOpened, now)) return;
    // Leave lastOpened untouched outside the window: the daily-check alarm will
    // come around again, and a later run inside the window must still happen.
    if (!isWithinAutoRunWindow(
        now,
        s.autoRunStart ?? DEFAULTS.autoRunStart,
        s.autoRunEnd ?? DEFAULTS.autoRunEnd,
    )) return;
    await runRewards();
    await setStorageItem('lastOpened', localDay(now), StorageValues.SYNC);
}

// Synced between computers, so it must not depend on the browser's language: two
// computers writing "12/24/2026" and "24. 12. 2026" kept starting each other's run.
function localDay(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Versions before 3.6.0 saved the language-dependent form.
function isSameLocalDay(saved: unknown, now: Date): boolean {
    return saved === localDay(now) || saved === now.toLocaleDateString();
}

export function isDailyCheckAlarm(name: string): boolean {
    return name === DAILY_CHECK_ALARM;
}

// Armed only while the daily run and at least one task are on, so a fully disabled
// extension is not woken every few hours for nothing — the same discipline
// tabCleanup uses for its sweep alarm.
export async function scheduleDailyCheckAlarm(forceReschedule = false): Promise<void> {
    const s = await getStorageItems(
        ['autoRun', 'active', 'autoDaily', 'claimPoints', 'autoRunStart', 'autoRunEnd'],
        StorageValues.SYNC
    );
    const start = s.autoRunStart ?? DEFAULTS.autoRunStart;
    const end = s.autoRunEnd ?? DEFAULTS.autoRunEnd;
    const hasTaskOn =
        (s.active ?? DEFAULTS.active) ||
        (s.autoDaily ?? DEFAULTS.autoDaily) ||
        (s.claimPoints ?? DEFAULTS.claimPoints);
    const isEnabled = (s.autoRun ?? DEFAULTS.autoRun) && hasTaskOn && isAutoRunWindowValid(start, end);
    if (isEnabled) {
        // A changed time window has to move the first fire; the storage watcher
        // asks for that explicitly, while ordinary worker starts keep the alarm.
        if (forceReschedule) await browser.alarms.clear(DAILY_CHECK_ALARM);
        // This runs on every worker start, and re-creating an alarm restarts its
        // countdown, so one that is already armed keeps its schedule.
        if (!(await browser.alarms.get(DAILY_CHECK_ALARM))) {
            const windowStart = nextAutoRunWindowStart(new Date(), start, end);
            if (windowStart) {
                // Starting the periodic alarm at the window's opening means a
                // window shorter than the six-hour period is still hit, and the
                // 24-hour day keeps every later first fire at the same time.
                browser.alarms.create(DAILY_CHECK_ALARM, {
                    when: windowStart.getTime(),
                    periodInMinutes: DAILY_CHECK_PERIOD_MINUTES,
                });
            } else {
                browser.alarms.create(DAILY_CHECK_ALARM, { periodInMinutes: DAILY_CHECK_PERIOD_MINUTES });
            }
        }
    } else {
        await browser.alarms.clear(DAILY_CHECK_ALARM);
    }
}

export async function handleDailyCheckAlarm(alarm: { name: string }): Promise<void> {
    if (alarm.name !== DAILY_CHECK_ALARM) return;
    await checkLastOpened();
}

// Re-arms (or disarms) the alarm the moment a relevant toggle changes, so
// turning a daily feature on/off takes effect immediately rather than waiting
// for the next restart — including a toggle synced in from another device.
export function watchDailyFeatureToggles(): void {
    storage.watch<boolean>('sync:autoRun', () => void scheduleDailyCheckAlarm());
    storage.watch<boolean>('sync:active', () => void scheduleDailyCheckAlarm());
    storage.watch<boolean>('sync:autoDaily', () => void scheduleDailyCheckAlarm());
    storage.watch<boolean>('sync:claimPoints', () => void scheduleDailyCheckAlarm());
    storage.watch<string>('sync:autoRunStart', () => void scheduleDailyCheckAlarm(true));
    storage.watch<string>('sync:autoRunEnd', () => void scheduleDailyCheckAlarm(true));
}

// Tells the website who uninstalled (version, browser, language, install date).
// Best effort: a browser that refuses must not stop the rest of install or update.
async function setUninstallPage(installed: string | undefined): Promise<void> {
    try {
        const url = buildUninstallUrl({
            extension: EXTENSION_NAME,
            version: browser.runtime.getManifest().version,
            browser: detectBrowser(navigator.userAgent, import.meta.env.FIREFOX),
            lang: uiLocale(),
            installed,
        });
        await browser.runtime.setUninstallURL(url);
    } catch (error) {
        console.error('Could not set the uninstall page', error);
    }
}

// Settings sync, so an install on a second computer can find the user's own
// choices already there. Those stay.
async function seedMissingSettings(): Promise<void> {
    const defaults: Record<string, unknown> = { ...DEFAULTS, isSearching: false, currentSearch: 0 };
    const stored = await getStorageItems(Object.keys(defaults), StorageValues.SYNC);
    const missing = Object.entries(defaults).filter(([key]) => stored[key] == null);
    if (missing.length > 0) await setStorageItems(Object.fromEntries(missing), StorageValues.SYNC);
}

export async function handleInstallOrUpdate(details: { reason: string }): Promise<void> {
    if (details.reason === 'install') {
        const installedOn = todayUtc(new Date());
        await seedMissingSettings();
        try {
            await setStorageItem(INSTALLED_ON_KEY, installedOn);
        } catch (error) {
            console.error('Could not save the install date', error);
        }
        await setUninstallPage(installedOn);
        setTimeout(() => {
            browser.tabs.create({ url: withSiteLanguage(WEBSITE_URL), active: true })
                .catch((error) => console.error('Could not open the welcome page', error));
        }, 1000);
    } else if (details.reason === 'update') {
        setBadgeText(t('updateBadge'));
        const installedOn = await getStorageItem<string>(INSTALLED_ON_KEY);
        await setUninstallPage(installedOn ?? undefined);
    }
}

export async function handleStartup(): Promise<void> {
    // Firefox keeps the uninstall address only for the session, so set it again.
    try {
        const installedOn = await getStorageItem<string>(INSTALLED_ON_KEY);
        await setUninstallPage(installedOn ?? undefined);
    } catch (error) {
        console.error('Could not read the install date', error);
    }
    await oneAtATime(async () => {
        // A search run never survives a browser restart, so clear its state *before*
        // today's run is considered: alarms outlive the session and would resume
        // opening Bing tabs on their own, and resetting the flag afterwards used to
        // clobber the `isSearching` that a fresh run had just set. The daily-check
        // alarm can start today's run just before this gets its turn, though, and
        // that run belongs to this session, so it is left alone.
        if (!(await hasRunStartedInThisWorker())) {
            await stopSearches();
            await setStorageItems({ currentSearch: 0 }, StorageValues.SYNC);
            // Tab ids do not survive a browser restart, so anything still registered
            // for cleanup points at tabs that no longer exist.
            await clearTrackedTabs();
        }
        const s = await getStorageItems(['active', 'autoDaily', 'claimPoints'], StorageValues.SYNC);
        if (s.active || s.autoDaily || s.claimPoints) await runIfNewDay();
    });
    await scheduleDailyCheckAlarm();
}

async function hasRunStartedInThisWorker(): Promise<boolean> {
    const startedAt = await getStorageItem<number>(RUN_STARTED_AT_KEY);
    return Number.isFinite(startedAt) && (startedAt as number) >= WORKER_STARTED_AT;
}
