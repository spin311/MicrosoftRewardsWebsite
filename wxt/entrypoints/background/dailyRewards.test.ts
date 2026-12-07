// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { openDailyRewards } from './dailyRewards';
import { sweepStaleTabs } from './tabCleanup';

const DASHBOARD_URL = 'https://rewards.bing.com/dashboard';
const VISIT_TIME_LIMIT_MS = 90_000;
const DAILY_TAB_HARD_CLOSE_MS = 20_000;

// What the dashboard tab's content script answers. `false` means no content
// script is there: the tab shows a sign-in page, or a page the user went to.
interface ContentScript {
  answersRun: boolean;
  answersPing: boolean;
}

function stubContentScript(script: ContentScript) {
  return vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (_tabId, message: any) => {
    const isAnswering = message.action === 'runDashboard' ? script.answersRun : script.answersPing;
    if (!isAnswering) throw new Error('Could not establish connection. Receiving end does not exist.');
    return true;
  });
}

async function openTabIds(): Promise<number[]> {
  return (await fakeBrowser.tabs.query({})).map((tab) => tab.id!);
}

// Opens the dashboard and lets it load, as far as the content script being told
// to run.
async function startVisit(script: ContentScript): Promise<number> {
  stubContentScript(script);
  const visit = openDailyRewards({ doDailySet: true, doClaim: false });
  await vi.advanceTimersByTimeAsync(0);
  const dashboard = (await fakeBrowser.tabs.query({})).find((tab) => tab.url === DASHBOARD_URL);
  await fakeBrowser.tabs.onUpdated.trigger(dashboard!.id!, { status: 'complete' }, dashboard!);
  await vi.advanceTimersByTimeAsync(300);
  await visit;
  return dashboard!.id!;
}

// A message from the dashboard's content script, with the reply it gets.
async function fromDashboard(dashboardId: number, action: string) {
  const sendResponse = vi.fn();
  // The fake's trigger is typed without the third argument real listeners get.
  const trigger = fakeBrowser.runtime.onMessage.trigger as (...args: unknown[]) => Promise<unknown>;
  await trigger({ action }, { tab: { id: dashboardId } }, sendResponse);
  return sendResponse;
}

// A tab opened from the dashboard, by a card click or by the user.
async function openFromDashboard(dashboardId: number): Promise<number> {
  const tab = await fakeBrowser.tabs.create({ url: 'https://www.bing.com/search?q=quiz' });
  await fakeBrowser.tabs.onCreated.trigger({ ...tab, openerTabId: dashboardId });
  return tab.id!;
}

describe('openDailyRewards', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  describe('closing the dashboard', () => {
    it('closes it as soon as the content script reports done', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });

      await fromDashboard(dashboardId, 'dashboardDone');
      await vi.advanceTimersByTimeAsync(0);

      expect(await openTabIds()).not.toContain(dashboardId);
    });

    it('closes it at the time limit while it still shows the rewards site', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });

      await vi.advanceTimersByTimeAsync(VISIT_TIME_LIMIT_MS);

      expect(await openTabIds()).not.toContain(dashboardId);
    });

    // A signed-out user lands on the sign-in page, where no content script runs.
    // That tab never became the user's, so it closes as before.
    it('closes it at the time limit when it never got past the sign-in page', async () => {
      const dashboardId = await startVisit({ answersRun: false, answersPing: false });

      await vi.advanceTimersByTimeAsync(VISIT_TIME_LIMIT_MS);

      expect(await openTabIds()).not.toContain(dashboardId);
    });

    // Regression (#63): the dashboard opens in front, so the user's next typed
    // address or click can land in it, and that page was closed at the limit.
    it('leaves it open once the user has taken it to another page', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: false });

      await vi.advanceTimersByTimeAsync(VISIT_TIME_LIMIT_MS);

      expect(await openTabIds()).toContain(dashboardId);
    });

    it('does not switch away from a dashboard tab the user has taken over', async () => {
      const userTab = await fakeBrowser.tabs.create({ url: 'https://example.com/', active: true });
      vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValueOnce([userTab]);
      const dashboardId = await startVisit({ answersRun: true, answersPing: false });
      const update = vi.spyOn(fakeBrowser.tabs, 'update');

      await vi.advanceTimersByTimeAsync(VISIT_TIME_LIMIT_MS);

      expect(update).not.toHaveBeenCalledWith(userTab.id, { active: true });
      expect(await openTabIds()).toContain(dashboardId);
    });

    it('does not leave a taken-over dashboard for the cleanup sweep to close', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: false });
      await vi.advanceTimersByTimeAsync(VISIT_TIME_LIMIT_MS);

      await vi.advanceTimersByTimeAsync(5 * 60_000);
      await sweepStaleTabs();

      expect(await openTabIds()).toContain(dashboardId);
    });
  });

  describe('tabs opened from the dashboard', () => {
    it('closes the tab a daily-set click opens', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });

      await fromDashboard(dashboardId, 'dailySetClick');
      const clickTab = await openFromDashboard(dashboardId);
      await vi.advanceTimersByTimeAsync(DAILY_TAB_HARD_CLOSE_MS);

      expect(await openTabIds()).not.toContain(clickTab);
    });

    // The content script waits for this answer before it clicks, so the click
    // is announced before its tab can appear.
    it('answers the click announcement', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });

      const sendResponse = await fromDashboard(dashboardId, 'dailySetClick');

      expect(sendResponse).toHaveBeenCalledWith(true);
    });

    // Regression (#63): every tab opened from the dashboard was closed, including
    // one the user opened while it was in front.
    it('leaves open a tab the user opens from the dashboard', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });

      const userTab = await openFromDashboard(dashboardId);
      await vi.advanceTimersByTimeAsync(DAILY_TAB_HARD_CLOSE_MS);

      expect(await openTabIds()).toContain(userTab);
    });

    it('leaves open a tab the user opens well after a click', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });
      await fromDashboard(dashboardId, 'dailySetClick');
      await openFromDashboard(dashboardId);

      await vi.advanceTimersByTimeAsync(5_000);
      const userTab = await openFromDashboard(dashboardId);
      await vi.advanceTimersByTimeAsync(DAILY_TAB_HARD_CLOSE_MS);

      expect(await openTabIds()).toContain(userTab);
    });

    it('closes one tab per click', async () => {
      const dashboardId = await startVisit({ answersRun: true, answersPing: true });
      await fromDashboard(dashboardId, 'dailySetClick');

      const clickTab = await openFromDashboard(dashboardId);
      const userTab = await openFromDashboard(dashboardId);
      await vi.advanceTimersByTimeAsync(DAILY_TAB_HARD_CLOSE_MS);

      expect(await openTabIds()).not.toContain(clickTab);
      expect(await openTabIds()).toContain(userTab);
    });
  });
});
