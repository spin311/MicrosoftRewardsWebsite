// @vitest-environment node
// Background scheduling needs no DOM; node avoids the esbuild/jsdom clash that
// WXT's `#imports` transform triggers (same reason as searchRunner.test.ts).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  checkLastOpened,
  handleDailyCheckAlarm,
  handleInstallOrUpdate,
  handleStartup,
  runRewards,
  scheduleDailyCheckAlarm,
} from './dailySchedule';
import { getStorageItem, setStorageItems } from '@/entrypoints/hooks/useStorage';
import { StorageValues } from '@/entrypoints/enums/storageValues';

const DASHBOARD_URL = 'https://rewards.bing.com/dashboard';

function trackCreatedTabs(): string[] {
  const urls: string[] = [];
  vi.spyOn(fakeBrowser.tabs, 'create').mockImplementation(async (info: any) => {
    urls.push(String(info.url));
    return { id: urls.length } as any;
  });
  return urls;
}

// The daily-set run is deliberately fire-and-forget, so it is still mid-flight
// when runRewards resolves; let its pending work settle before asserting on tabs.
async function flushPendingWork(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

// Startup also sets the uninstall address, which needs these browser APIs.
function stubLifecycleApis() {
  vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '3.5.0' } as any);
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('pt-BR');
  return vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);
}

async function seed(values: Record<string, unknown>): Promise<void> {
  await setStorageItems(
    { active: true, autoDaily: true, searches: 5, timeout: 60, closeTime: 5, ...values },
    StorageValues.SYNC
  );
}

describe('runRewards', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    // The daily-set flow arms long safety timers that nothing in these tests
    // waits on; fake timers keep them from holding the run open.
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  // Regression: runRewards used to `await openDailyRewards()`, whose load promise
  // only resolved on the dashboard tab reporting "complete". A dashboard closed by
  // the user, removed by our own safety timer, or lost to a torn-down MV3 service
  // worker left that promise pending forever, so startSearches was never reached
  // and not a single search ran all day.
  it('starts the searches even when the dashboard never reports "complete"', async () => {
    const urls = trackCreatedTabs();
    await seed({});

    await runRewards();
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
    expect(await getStorageItem<boolean>('isSearching', StorageValues.SYNC)).toBe(true);
  });

  it('opens no dashboard when "Daily set" is off, but still searches', async () => {
    const urls = trackCreatedTabs();
    await seed({ autoDaily: false });

    await runRewards();
    await flushPendingWork();

    expect(urls).not.toContain(DASHBOARD_URL);
    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
  });

  it('runs no searches when "Daily searches" is off, but still opens the dashboard', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: false });

    await runRewards();
    await flushPendingWork();

    expect(urls).toEqual([DASHBOARD_URL]);
    expect(await getStorageItem<boolean>('isSearching', StorageValues.SYNC)).not.toBe(true);
  });

  // "Claim points" is the second job on the same dashboard tab, so it has to be
  // able to open that tab on its own — a user who only wants their points
  // claimed should not have to enable the daily set to get it.
  it('opens the dashboard for "Claim points" alone', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: false, autoDaily: false, claimPoints: true });

    await runRewards();
    await flushPendingWork();

    expect(urls).toEqual([DASHBOARD_URL]);
  });

  // One tab covers both jobs: two would fight over the foreground, and the SPA
  // only renders while visible.
  it('opens a single dashboard when both dashboard jobs are on', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: false, autoDaily: true, claimPoints: true });

    await runRewards();
    await flushPendingWork();

    expect(urls).toEqual([DASHBOARD_URL]);
  });

  it('opens nothing when every toggle is off', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: false, autoDaily: false, claimPoints: false });

    await runRewards();
    await flushPendingWork();

    expect(urls).toEqual([]);
  });
});

describe('handleStartup', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    stubLifecycleApis();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  const startupUninstallUrl = (installed?: string) =>
    'https://svitspindler.com/uninstall?extension=Microsoft+Automatic+Rewards&v=3.5.0&browser=chrome&lang=pt-BR' +
    (installed ? `&installed=${installed}` : '');

  it('sets the uninstall address on startup without opening a tab', async () => {
    const urls = trackCreatedTabs();
    const setUninstallURL = stubLifecycleApis();

    await handleStartup();

    expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(startupUninstallUrl());
    expect(urls).toEqual([]);
  });

  it('passes the saved install date when it sets the address on startup', async () => {
    trackCreatedTabs();
    const setUninstallURL = stubLifecycleApis();
    await setStorageItems({ installedOn: '2026-12-01' }, StorageValues.LOCAL);

    await handleStartup();

    expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(startupUninstallUrl('2026-12-01'));
  });

  it('logs a refused uninstall address on startup and still arms the alarm', async () => {
    trackCreatedTabs();
    vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockRejectedValue(new Error('not supported'));
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await seed({ active: true, autoDaily: false });

    await expect(handleStartup()).resolves.toBeUndefined();

    expect(logError).toHaveBeenCalled();
    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeDefined();
  });

  // The automatic daily run is the path users actually hit, so the "Daily set"
  // toggle has to be honoured there too, not just on the popup's button.
  it('opens no dashboard on the automatic daily run when "Daily set" is off', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: true, autoDaily: false });

    await handleStartup();
    await flushPendingWork();

    expect(urls).not.toContain(DASHBOARD_URL);
    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
  });

  it('opens the dashboard on the automatic daily run when "Daily set" is on', async () => {
    const urls = trackCreatedTabs();
    await seed({ active: false, autoDaily: true });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toEqual([DASHBOARD_URL]);
  });

  it('drops a tab registry left over from the previous session', async () => {
    // Both toggles off, so no run starts and re-registers tabs of its own.
    await seed({ active: false, autoDaily: false });
    await setStorageItems({ trackedTabs: { 7: 1 } }, StorageValues.LOCAL);

    await handleStartup();

    expect(await getStorageItem('trackedTabs', StorageValues.LOCAL)).toEqual({});
  });

  // The once-per-day gate used to only get re-checked on the next browser
  // restart; arming this alarm on startup is what lets it fire again on its own.
  it('arms the daily-check alarm when a daily feature is enabled', async () => {
    trackCreatedTabs();
    await seed({});

    await handleStartup();

    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeDefined();
  });

  it('does not arm the daily-check alarm when every daily feature is off', async () => {
    trackCreatedTabs();
    await seed({ active: false, autoDaily: false });

    await handleStartup();

    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeUndefined();
  });
});

describe('handleInstallOrUpdate', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  // "Open first result" navigates the search tab off the Bing results page, which
  // risks the search not being credited, so a fresh install must start with it off.
  it('seeds a new install with "open first result" disabled', async () => {
    trackCreatedTabs();

    await handleInstallOrUpdate({ reason: 'install' });

    expect(await getStorageItem<boolean>('openFirstResult', StorageValues.SYNC)).toBe(false);
  });

  // Claiming clicks through a real transaction on the account, so it is opt-in:
  // a fresh install must not start out pressing it.
  it('seeds a new install with "claim points" disabled', async () => {
    trackCreatedTabs();

    await handleInstallOrUpdate({ reason: 'install' });

    expect(await getStorageItem<boolean>('claimPoints', StorageValues.SYNC)).toBe(false);
  });

  describe('uninstall address and welcome tab', () => {
    const WELCOME_URL = 'https://svitspindler.com/microsoft-automatic-rewards?welcome=1';
    const TODAY = '2026-12-04';
    const VERSION = '3.5.0';
    const LANG = 'pt-BR';

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
      vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: VERSION } as any);
      vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue(LANG);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    function uninstallUrl(installed?: string): string {
      const params = new URLSearchParams({
        extension: 'Microsoft Automatic Rewards',
        v: VERSION,
        browser: 'chrome',
        lang: LANG,
      });
      if (installed) params.set('installed', installed);
      return `https://svitspindler.com/uninstall?${params.toString()}`;
    }

    it('on install sets the uninstall address, saves the install date and opens the welcome tab', async () => {
      const urls = trackCreatedTabs();
      const setUninstallURL = vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);

      await handleInstallOrUpdate({ reason: 'install' });
      await vi.advanceTimersByTimeAsync(1000);

      expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(uninstallUrl(TODAY));
      expect(urls).toEqual([WELCOME_URL]);
      expect(await getStorageItem<string>('installedOn', StorageValues.LOCAL)).toBe(TODAY);
    });

    // The tab follows the popup's catalogue; the uninstall address keeps the browser's UI language.
    it("on install opens the welcome tab in the popup's language when it has a translation", async () => {
      const urls = trackCreatedTabs();
      const setUninstallURL = vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);
      const getMessage = fakeBrowser.i18n.getMessage;
      vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((name: string, substitutions?: string | string[]) =>
        name === 'localeTag' ? 'zh-CN' : getMessage(name, substitutions),
      );

      await handleInstallOrUpdate({ reason: 'install' });
      await vi.advanceTimersByTimeAsync(1000);

      expect(urls).toEqual([`${WELCOME_URL}&lang=zh-CN`]);
      expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(uninstallUrl(TODAY));
    });

    it('on update without an install date sets an address without installed and opens no tab', async () => {
      const urls = trackCreatedTabs();
      const setUninstallURL = vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);

      await handleInstallOrUpdate({ reason: 'update' });
      await vi.advanceTimersByTimeAsync(2000);

      expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(uninstallUrl());
      expect(setUninstallURL.mock.calls[0][0]).not.toContain('installed');
      expect(urls).toEqual([]);
    });

    it('on update passes the saved install date', async () => {
      await setStorageItems({ installedOn: '2026-12-01' }, StorageValues.LOCAL);
      const setUninstallURL = vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);

      await handleInstallOrUpdate({ reason: 'update' });

      expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(uninstallUrl('2026-12-01'));
    });

    it('on install still seeds defaults and opens the tab when setUninstallURL rejects', async () => {
      const urls = trackCreatedTabs();
      vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockRejectedValue(new Error('not supported'));
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});

      await expect(handleInstallOrUpdate({ reason: 'install' })).resolves.toBeUndefined();
      await vi.advanceTimersByTimeAsync(1000);

      expect(await getStorageItem<boolean>('openFirstResult', StorageValues.SYNC)).toBe(false);
      expect(urls).toEqual([WELCOME_URL]);
      expect(logError).toHaveBeenCalled();
    });

    it('on install keeps the uninstall address and defaults when tabs.create rejects, and logs it', async () => {
      const setUninstallURL = vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockResolvedValue(undefined);
      vi.spyOn(fakeBrowser.tabs, 'create').mockRejectedValue(new Error('refused'));
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});

      await expect(handleInstallOrUpdate({ reason: 'install' })).resolves.toBeUndefined();
      await vi.advanceTimersByTimeAsync(1000);

      expect(setUninstallURL).toHaveBeenCalledExactlyOnceWith(uninstallUrl(TODAY));
      expect(await getStorageItem<boolean>('openFirstResult', StorageValues.SYNC)).toBe(false);
      expect(logError).toHaveBeenCalledOnce();
    });
  });

  // Setting it is best effort: if the browser refuses, the update must still badge "New".
  it('still badges "New" on update when setting the uninstall page fails', async () => {
    vi.spyOn(fakeBrowser.runtime, 'setUninstallURL').mockRejectedValue(new Error('not supported'));
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

    await expect(handleInstallOrUpdate({ reason: 'update' })).resolves.toBeUndefined();

    expect(setBadgeText).toHaveBeenCalledWith(expect.objectContaining({ text: 'New' }));
    expect(logError).toHaveBeenCalled();
  });
});

describe('scheduleDailyCheckAlarm', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
  });

  it('arms the alarm while a daily feature is enabled', async () => {
    await seed({});

    await scheduleDailyCheckAlarm();

    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeDefined();
  });

  // "Claim points" alone (no daily set, no daily searches) still needs the
  // once-per-day gate to run, so it has to arm the alarm on its own too.
  // This runs on every worker start, and re-creating an alarm restarts its
  // countdown, so a worker woken more often than every 6 hours used to keep
  // pushing the day check back.
  it('leaves an already armed alarm on its schedule', async () => {
    await seed({});
    const when = Date.now() + 60 * 60 * 1000;
    await fakeBrowser.alarms.create('dailyCheck', { when, periodInMinutes: 360 });

    await scheduleDailyCheckAlarm();

    expect((await fakeBrowser.alarms.get('dailyCheck'))?.scheduledTime).toBe(when);
  });

  it('arms the alarm when only "Claim points" is enabled', async () => {
    await seed({ active: false, autoDaily: false, claimPoints: true });

    await scheduleDailyCheckAlarm();

    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeDefined();
  });

  // Regression: an alarm left armed from before the user disabled every daily
  // feature would keep waking the worker every few hours for nothing.
  it('clears an existing alarm once every daily feature is off', async () => {
    await seed({ active: false, autoDaily: false, claimPoints: false });
    fakeBrowser.alarms.create('dailyCheck', { periodInMinutes: 360 });

    await scheduleDailyCheckAlarm();

    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeUndefined();
  });
});

describe('handleDailyCheckAlarm', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    stubLifecycleApis();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('ignores alarms it does not own', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: 'not a real date' });

    await handleDailyCheckAlarm({ name: 'someOtherAlarm' });
    await flushPendingWork();

    expect(urls).toEqual([]);
  });

  // This is the case a browser session that spans midnight without a restart
  // used to miss entirely: nothing but a restart ever re-ran checkLastOpened.
  it('runs the daily tasks once the date has rolled over since the last run', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: new Date(0).toLocaleDateString() });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
    expect(await getStorageItem<string>('lastOpened', StorageValues.SYNC)).toBe(new Date().toLocaleDateString('sv-SE'));
  });

  // On a morning start Chrome can deliver onStartup and the daily-check alarm
  // that came due overnight together. Both used to read yesterday's date before
  // either recorded today, so the dashboard and the searches opened twice.
  it('starts today\'s run once when startup and the alarm arrive together', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: new Date(0).toLocaleDateString() });

    await Promise.all([handleStartup(), handleDailyCheckAlarm({ name: 'dailyCheck' })]);
    await flushPendingWork();

    expect(urls.filter((url) => url === DASHBOARD_URL)).toHaveLength(1);
    expect(urls.filter((url) => url.startsWith('https://www.bing.com/search?q='))).toHaveLength(1);
  });

  // The alarm can win the race outright: its run is already going when the
  // startup handler's "leftover run" cleanup comes along, which used to stop it
  // after the first search.
  it('keeps a run the alarm started just before the startup handler ran', async () => {
    trackCreatedTabs();
    await seed({ lastOpened: new Date(0).toLocaleDateString() });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await handleStartup();
    await flushPendingWork();

    expect(await getStorageItem<boolean>('isSearching', StorageValues.SYNC)).toBe(true);
    expect(await fakeBrowser.alarms.get('openTabAlarm')).toBeDefined();
  });

  it('starts the run once and keeps it when the alarm is delivered first', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: new Date(0).toLocaleDateString() });

    await Promise.all([handleDailyCheckAlarm({ name: 'dailyCheck' }), handleStartup()]);
    await flushPendingWork();

    expect(urls.filter((url) => url.startsWith('https://www.bing.com/search?q='))).toHaveLength(1);
    expect(await getStorageItem<boolean>('isSearching', StorageValues.SYNC)).toBe(true);
  });

  it('keeps taking daily checks after one of them fails', async () => {
    await seed({ autoDaily: false, lastOpened: new Date(0).toLocaleDateString() });
    vi.spyOn(fakeBrowser.tabs, 'create').mockRejectedValueOnce(new Error('tab refused'));

    await expect(handleDailyCheckAlarm({ name: 'dailyCheck' })).rejects.toThrow('tab refused');
    const urls = trackCreatedTabs();
    await handleDailyCheckAlarm({ name: 'dailyCheck' });

    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
  });

  it('still stops a run left over from before the browser restarted', async () => {
    trackCreatedTabs();
    await seed({ active: false, autoDaily: false, isSearching: true, currentSearch: 3 });
    await setStorageItems({ runStartedAt: 0 }, StorageValues.LOCAL);
    await fakeBrowser.alarms.create('openTabAlarm', { delayInMinutes: 1 });

    await handleStartup();

    expect(await getStorageItem<boolean>('isSearching', StorageValues.SYNC)).toBe(false);
    expect(await fakeBrowser.alarms.get('openTabAlarm')).toBeUndefined();
  });

  it('does nothing when today has already run', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: new Date().toLocaleDateString() });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await flushPendingWork();

    expect(urls).toEqual([]);
  });
});

describe('"Run automatically" off', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    stubLifecycleApis();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('starts nothing when the browser opens and arms no daily check', async () => {
    const urls = trackCreatedTabs();
    await seed({ autoRun: false });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toEqual([]);
    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeUndefined();
  });

  it('starts nothing on a daily-check alarm armed before it was turned off', async () => {
    const urls = trackCreatedTabs();
    await seed({ autoRun: false });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await flushPendingWork();

    expect(urls).toEqual([]);
  });

  it('still runs the tasks from the button', async () => {
    const urls = trackCreatedTabs();
    await seed({ autoRun: false });

    await runRewards();
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
  });

  it('counts as on for installs from before the setting existed', async () => {
    const urls = trackCreatedTabs();
    await seed({ autoDaily: false });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toHaveLength(1);
    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeDefined();
  });
});

describe('once-a-day check', () => {
  const NOON = new Date(2026, 11, 24, 12);

  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOON);
  });
  afterEach(() => vi.useRealTimers());

  it('saves the day in a form that is the same in every language', async () => {
    trackCreatedTabs();
    await seed({ autoDaily: false });

    await checkLastOpened();

    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBe('2026-12-24');
  });

  it("does not run again for another computer's run today", async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: '2026-12-24' });

    await checkLastOpened();

    expect(urls).toEqual([]);
  });

  it('does not run again on the day of the update that changed the form', async () => {
    const urls = trackCreatedTabs();
    await seed({ lastOpened: NOON.toLocaleDateString() });

    await checkLastOpened();

    expect(urls).toEqual([]);
  });
});

describe('auto-run time window', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    stubLifecycleApis();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('does not run before the window and arms the check for its start', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 7, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00' });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toEqual([]);
    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBeNull();
    const alarm = await fakeBrowser.alarms.get('dailyCheck');
    expect(alarm?.scheduledTime).toBe(new Date(2026, 11, 24, 8, 0).getTime());
  });

  it('runs inside the window and schedules the next day at its start', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 9, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00' });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
    expect(urls.some((url) => url.startsWith('https://www.bing.com/search?q='))).toBe(true);
    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBe('2026-12-24');
    const alarm = await fakeBrowser.alarms.get('dailyCheck');
    expect(alarm?.scheduledTime).toBe(new Date(2026, 11, 25, 8, 0).getTime());
  });

  it('does not run after the window and arms the check for the next day', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 18, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00' });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toEqual([]);
    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBeNull();
    const alarm = await fakeBrowser.alarms.get('dailyCheck');
    expect(alarm?.scheduledTime).toBe(new Date(2026, 11, 25, 8, 0).getTime());
  });

  it('still runs at any time when the window is the 00:00-00:00 default', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 3, 0));
    const urls = trackCreatedTabs();
    await seed({});

    await handleStartup();
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
  });

  it('does not run or arm a check for an invalid window', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 12, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '17:00', autoRunEnd: '08:00' });

    await handleStartup();
    await flushPendingWork();

    expect(urls).toEqual([]);
    expect(await fakeBrowser.alarms.get('dailyCheck')).toBeUndefined();
  });

  it('skips the daily-check alarm outside the window without marking the day done', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 7, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00', lastOpened: '2026-12-23' });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await flushPendingWork();

    expect(urls).toEqual([]);
    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBe('2026-12-23');
  });

  it('runs the daily-check alarm when it fires at the window start', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 8, 0));
    const urls = trackCreatedTabs();
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00', lastOpened: '2026-12-23' });

    await handleDailyCheckAlarm({ name: 'dailyCheck' });
    await flushPendingWork();

    expect(urls).toContain(DASHBOARD_URL);
    expect(await getStorageItem('lastOpened', StorageValues.SYNC)).toBe('2026-12-24');
  });

  it('moves an existing alarm when the window changes', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 7, 0));
    await seed({ autoRunStart: '08:00', autoRunEnd: '17:00' });
    await fakeBrowser.alarms.create('dailyCheck', {
      when: new Date(2026, 11, 24, 9, 0).getTime(),
      periodInMinutes: 360,
    });

    await scheduleDailyCheckAlarm(true);

    const alarm = await fakeBrowser.alarms.get('dailyCheck');
    expect(alarm?.scheduledTime).toBe(new Date(2026, 11, 24, 8, 0).getTime());
  });
});

describe('install with settings already synced from another computer', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
    stubLifecycleApis();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('keeps them and fills in only what is missing', async () => {
    trackCreatedTabs();
    await setStorageItems({ active: false, searches: 20 }, StorageValues.SYNC);

    await handleInstallOrUpdate({ reason: 'install' });

    expect(await getStorageItem('active', StorageValues.SYNC)).toBe(false);
    expect(await getStorageItem('searches', StorageValues.SYNC)).toBe(20);
    expect(await getStorageItem('timeout', StorageValues.SYNC)).toBe(60);
    expect(await getStorageItem('autoRun', StorageValues.SYNC)).toBe(true);
    expect(await getStorageItem('autoRunStart', StorageValues.SYNC)).toBe('00:00');
    expect(await getStorageItem('autoRunEnd', StorageValues.SYNC)).toBe('00:00');
  });
});
