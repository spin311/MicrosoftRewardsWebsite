export type BrowserName = 'chrome' | 'firefox' | 'edge';

const UNINSTALL_URL = 'https://svitspindler.com/uninstall';

export function detectBrowser(userAgent: string, isFirefoxBuild: boolean): BrowserName {
    if (isFirefoxBuild) return 'firefox';
    return userAgent.includes('Edg/') ? 'edge' : 'chrome';
}

export function buildUninstallUrl(p: {
    extension: string;
    version: string;
    browser: BrowserName;
    lang: string;
    installed?: string;
}): string {
    const params = new URLSearchParams({
        extension: p.extension,
        v: p.version,
        browser: p.browser,
        lang: p.lang,
    });
    if (p.installed) params.set('installed', p.installed);
    return `${UNINSTALL_URL}?${params.toString()}`;
}

export function todayUtc(now: Date): string {
    return now.toISOString().slice(0, 10);
}
