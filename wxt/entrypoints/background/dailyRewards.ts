import { browser } from 'wxt/browser';
import { getRndInteger } from '@/entrypoints/utils/helpers';
import { trackTab, untrackTab } from './tabCleanup';

// Safety cap: close the dashboard tab even if the content script never reports
// done (page failed to render the daily sets, message dropped, etc.).
const DAILY_TAB_MAX_LIFETIME_MS = 90000;
// A daily-set search tab is closed a random few seconds after it finishes
// loading (so the search registers before we close it).
const DAILY_LINK_MIN_LINGER_MS = 2000;
const DAILY_LINK_MAX_LINGER_MS = 5000;
// Fallback: close a daily-set tab this long after it opened even if it never
// reports "complete".
const DAILY_LINK_HARD_CLOSE_MS = 20000;
// Give up waiting on the dashboard to load rather than leaving the promise
// pending forever when the tab is closed (by the user or by `finish`) or the
// load event never arrives.
const DASHBOARD_LOAD_TIMEOUT_MS = 30000;
// The content script announces each card click before it makes it; the tab that
// click opens is expected within this long. Clicks are 1-2s apart.
const CLICK_TAB_WINDOW_MS = 3000;

export interface DashboardJobs {
    doDailySet: boolean;
    doClaim: boolean;
}

// Opens the rewards dashboard and tells the content script which of its jobs to
// run: clicking the daily-set cards (that click is what credits the points) and
// pressing "Ready to claim". The dashboard is opened ACTIVE: browsers pause
// rendering/timers in hidden tabs, so the SPA won't render its daily-set grid or
// its claim flyout — nor keep the click loop running — unless the tab is
// visible. We restore the user's previous tab when done. Each daily-set click
// opens a search in its own tab (auto-closed shortly after it loads); if such a
// tab grabs focus we snap it back to the dashboard so it stays rendered.
//
// Being in front, the dashboard also catches what the user does next: a typed
// address, a link opened in a new tab. Those pages are the user's, so only the
// tabs announced card clicks open are closed, and the dashboard itself only while
// it still shows the rewards site (#63).
export async function openDailyRewards(jobs: DashboardJobs): Promise<void> {
    const previousActiveTabId = await getActiveTabId();

    const tab = await browser.tabs.create({ url: 'https://rewards.bing.com/dashboard', active: true });
    const dashboardId = tab.id!;
    // The `finish` timer below is the precise close; this is the backstop for
    // when the service worker is torn down before it ever fires.
    await trackTab(dashboardId, DAILY_TAB_MAX_LIFETIME_MS);

    // Until when each announced click's tab is expected, oldest first.
    let clickTabDeadlines: number[] = [];
    // Set once the content script has answered from the dashboard. A tab that
    // never got that far (a signed-out user's sign-in page) is still the run's.
    let hasShownDashboard = false;

    function onCreated(created: { id?: number; openerTabId?: number }): void {
        if (created.openerTabId !== dashboardId || created.id == null) return;
        const now = Date.now();
        const pending = clickTabDeadlines.filter((deadline) => deadline >= now);
        if (pending.length === 0) return;
        clickTabDeadlines = pending.slice(1);
        // Keep the dashboard foregrounded so it stays rendered and keeps
        // clicking; the search tab still loads in the background and credits.
        browser.tabs.update(dashboardId, { active: true }).catch(() => {});
        closeDailyTabAfterLoad(created.id);
    }
    browser.tabs.onCreated.addListener(onCreated);

    let done = false;
    async function finish(isOnDashboard: boolean): Promise<void> {
        if (done) return;
        done = true;
        browser.runtime.onMessage.removeListener(dashboardListener);
        browser.tabs.onCreated.removeListener(onCreated);
        const isStillOurs = isOnDashboard || !hasShownDashboard || (await isShowingDashboard(dashboardId));
        void untrackTab(dashboardId);
        if (!isStillOurs) return;
        browser.tabs.remove(dashboardId).catch(() => {});
        if (previousActiveTabId != null) {
            browser.tabs.update(previousActiveTabId, { active: true }).catch(() => {});
        }
    }

    function dashboardListener(
        message: { action?: string },
        sender: { tab?: { id?: number } },
        sendResponse: (response: boolean) => void
    ): void {
        if (sender.tab?.id !== dashboardId) return;
        if (message.action === 'dashboardDone') {
            void finish(true);
        } else if (message.action === 'dailySetClick') {
            const now = Date.now();
            clickTabDeadlines = [...clickTabDeadlines.filter((deadline) => deadline >= now), now + CLICK_TAB_WINDOW_MS];
            sendResponse(true);
        }
    }
    browser.runtime.onMessage.addListener(dashboardListener);
    setTimeout(() => void finish(false), DAILY_TAB_MAX_LIFETIME_MS);

    await new Promise<void>((resolve) => {
        let isSettled = false;
        function settle(): void {
            if (isSettled) return;
            isSettled = true;
            browser.tabs.onUpdated.removeListener(loadListener);
            clearTimeout(giveUpTimer);
            resolve();
        }
        function loadListener(updatedId: number, changeInfo: { status?: string }): void {
            if (updatedId !== dashboardId || changeInfo.status !== 'complete') return;
            browser.tabs.onUpdated.removeListener(loadListener);
            setTimeout(() => {
                browser.tabs
                    .sendMessage(dashboardId, { action: 'runDashboard', ...jobs })
                    .then((reply) => {
                        if (reply === true) hasShownDashboard = true;
                    })
                    .catch(() => {});
                settle();
            }, 300);
        }
        browser.tabs.onUpdated.addListener(loadListener);
        const giveUpTimer = setTimeout(settle, DASHBOARD_LOAD_TIMEOUT_MS);
    });
}

// Our content script answers only from the rewards site, so no answer means the
// tab now shows something else (or is gone).
async function isShowingDashboard(tabId: number): Promise<boolean> {
    try {
        return (await browser.tabs.sendMessage(tabId, { action: 'isDashboard' })) === true;
    } catch {
        return false;
    }
}

async function getActiveTabId(): Promise<number | undefined> {
    try {
        const tabs = await browser.tabs.query({ active: true, lastFocusedWindow: true });
        return tabs[0]?.id;
    } catch {
        return undefined;
    }
}

// Close a daily-set search tab a random few seconds after it finishes loading,
// with a hard cap in case it never reports "complete".
function closeDailyTabAfterLoad(tabId: number): void {
    void trackTab(tabId, DAILY_LINK_HARD_CLOSE_MS);
    let closed = false;
    function close(): void {
        if (closed) return;
        closed = true;
        browser.tabs.onUpdated.removeListener(loadListener);
        browser.tabs.get(tabId).then(() => browser.tabs.remove(tabId)).catch(() => {});
        void untrackTab(tabId);
    }
    function loadListener(updatedId: number, changeInfo: { status?: string }): void {
        if (updatedId === tabId && changeInfo.status === 'complete') {
            browser.tabs.onUpdated.removeListener(loadListener);
            setTimeout(close, getRndInteger(DAILY_LINK_MIN_LINGER_MS, DAILY_LINK_MAX_LINGER_MS));
        }
    }
    browser.tabs.onUpdated.addListener(loadListener);
    setTimeout(close, DAILY_LINK_HARD_CLOSE_MS);
}
