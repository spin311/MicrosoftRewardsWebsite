// Single source of truth for setting defaults, used by install seeding,
// background reads (fallbacks), and the popup's useStorage defaults.
export const DEFAULTS = {
    active: true,
    // Off: the tasks run only from the popup's button.
    autoRun: true,
    // Optional local time window for automatic runs. 00:00 to 00:00 means any
    // time, so installs from before this setting keep their previous behavior.
    autoRunStart: '00:00',
    autoRunEnd: '00:00',
    autoDaily: true,
    accountLevel: 'member',
    timeout: 60,
    searches: 5,
    closeTime: 5,
    // When on, each search tab opens its first organic result after a short
    // random delay (without stealing focus); otherwise the tab just loads the SERP.
    // Off by default: navigating off the results page risks the search not being
    // credited, so this stays opt-in.
    openFirstResult: false,
    // When on, the dashboard run also presses "Ready to claim" and confirms in
    // the flyout it opens. Off by default: it clicks through a real transaction
    // on the account, so existing users opt in rather than being enrolled by an
    // update — and with "Daily set" off it is what makes the dashboard tab open
    // at all, which briefly takes focus.
    claimPoints: false,
} as const;

// Selecting an account level sets a sensible default number of daily searches
// (the user can still override the number manually).
export const LEVEL_SEARCHES: Record<string, number> = {
    member: 5,
    silver: 10,
    gold: 20,
};
