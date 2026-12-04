import { describe, it, expect } from 'vitest';
import { buildUninstallUrl, detectBrowser, todayUtc } from './lifecycleUrls';

describe('buildUninstallUrl', () => {
  it('puts the parameters in the agreed order and keeps language tags intact', () => {
    expect(
      buildUninstallUrl({
        extension: 'Microsoft Automatic Rewards',
        version: '3.5.0',
        browser: 'chrome',
        lang: 'zh-CN',
        installed: '2026-12-04',
      })
    ).toBe(
      'https://svitspindler.com/uninstall?extension=Microsoft+Automatic+Rewards&v=3.5.0&browser=chrome&lang=zh-CN&installed=2026-12-04'
    );
  });

  it('leaves installed out when it is unknown', () => {
    const url = buildUninstallUrl({ extension: 'X', version: '3.5.0', browser: 'edge', lang: 'pt-BR' });
    expect(url).not.toContain('installed');
    expect(url).toContain('lang=pt-BR');
  });

  it('carries only extension, version and browser on Firefox, even with a language and install date', () => {
    expect(
      buildUninstallUrl({
        extension: 'Microsoft Automatic Rewards',
        version: '3.5.0',
        browser: 'firefox',
        lang: 'zh-CN',
        installed: '2026-12-04',
      })
    ).toBe('https://svitspindler.com/uninstall?extension=Microsoft+Automatic+Rewards&v=3.5.0&browser=firefox');
  });
});

describe('detectBrowser', () => {
  const chromeUa = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

  it('reports edge for Edge running the Chrome build', () => {
    expect(detectBrowser(`${chromeUa} Edg/131.0.0.0`, false)).toBe('edge');
  });

  it('reports chrome for a Chrome user agent', () => {
    expect(detectBrowser(chromeUa, false)).toBe('chrome');
  });

  it('reports firefox for the Firefox build whatever the user agent', () => {
    expect(detectBrowser(chromeUa, true)).toBe('firefox');
  });
});

describe('todayUtc', () => {
  it('uses the UTC date', () => {
    expect(todayUtc(new Date('2026-12-04T23:30:00-05:00'))).toBe('2026-12-05');
  });
});
