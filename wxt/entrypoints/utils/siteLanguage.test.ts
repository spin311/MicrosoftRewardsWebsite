import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { withSiteLanguage } from './siteLanguage';

// The shared test setup (vitest.setup.ts) answers browser.i18n from the English catalogue.
function useCatalogue(localeTag: string) {
    const getMessage = fakeBrowser.i18n.getMessage;
    vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((name: string, substitutions?: string | string[]) =>
        name === 'localeTag' ? localeTag : getMessage(name, substitutions),
    );
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('withSiteLanguage', () => {
    it('adds the language of a translated catalogue', () => {
        useCatalogue('zh-CN');

        expect(withSiteLanguage('https://svitspindler.com/contact', false)).toBe(
            'https://svitspindler.com/contact?lang=zh-CN',
        );
    });

    it('keeps a region code of digits, as in es-419', () => {
        useCatalogue('es-419');

        expect(withSiteLanguage('https://svitspindler.com/contact', false)).toBe(
            'https://svitspindler.com/contact?lang=es-419',
        );
    });

    it('writes a folder-style name as a BCP 47 tag', () => {
        useCatalogue('pt_BR');

        expect(withSiteLanguage('https://svitspindler.com/contact', false)).toBe(
            'https://svitspindler.com/contact?lang=pt-BR',
        );
    });

    // English is the fallback for every language without a translation: the
    // website then reads the browser's own language instead.
    it('leaves the address alone when the popup shows the English catalogue', () => {
        useCatalogue('en');

        expect(withSiteLanguage('https://svitspindler.com/donate?src=x', false)).toBe(
            'https://svitspindler.com/donate?src=x',
        );
    });

    // Mozilla counts browser settings as technical data that needs opt-in consent.
    it('leaves the address alone in the Firefox build', () => {
        useCatalogue('zh-CN');

        expect(withSiteLanguage('https://svitspindler.com/donate?src=x', true)).toBe(
            'https://svitspindler.com/donate?src=x',
        );
    });

    it('keeps the source tag and puts the language after it', () => {
        useCatalogue('zh-TW');

        expect(withSiteLanguage('https://svitspindler.com/donate?src=MicrosoftRewardsWebsite-popup', false)).toBe(
            'https://svitspindler.com/donate?src=MicrosoftRewardsWebsite-popup&lang=zh-TW',
        );
    });

    it('keeps the welcome flag and puts the language before a section anchor', () => {
        useCatalogue('fr');

        expect(withSiteLanguage('https://svitspindler.com/microsoft-automatic-rewards?welcome=1', false)).toBe(
            'https://svitspindler.com/microsoft-automatic-rewards?welcome=1&lang=fr',
        );
        expect(withSiteLanguage('https://svitspindler.com/microsoft-automatic-rewards?welcome=1#setup', false)).toBe(
            'https://svitspindler.com/microsoft-automatic-rewards?welcome=1&lang=fr#setup',
        );
    });

    it('leaves the address alone when the browser gives no catalogue tag', () => {
        useCatalogue('');

        expect(withSiteLanguage('https://svitspindler.com/contact', false)).toBe('https://svitspindler.com/contact');
    });

    it('follows the build it runs in when no browser is given (Chrome in tests)', () => {
        useCatalogue('vi');

        expect(withSiteLanguage('https://svitspindler.com/contact')).toBe('https://svitspindler.com/contact?lang=vi');
    });
});
