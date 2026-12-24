import { describe, it, expect } from 'vitest';
import { matchDailyAnchors, waitForDailyAnchors } from './dailyAnchors';

describe('matchDailyAnchors', () => {
  it('keeps daily-set cards (form/FORM code) and skips nav links, regardless of host or path', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="grid">
        <a href="https://rewards.bing.com/redeem">skip-redeem</a>
        <a href="https://www.bing.com/">skip-home</a>
        <a href="https://rewards.bing.com/redeem/sku/000434000001?">skip-sku</a>
        <a href="https://rewards.bing.com/refer?form=ML2XHD&rnoreward=1">refer</a>
        <a href="https://www.bing.com/search?q=Trip+to+Tokyo&FORM=tgrew4">tokyo</a>
        <a href="https://www.bing.com/search?q=Berlin+quiz&form=dsetqu">quiz</a>
      </div>
      <div class="other">
        <a href="https://www.bing.com/search?q=notgrid&form=x">skip-notgrid</a>
      </div>`;
    const anchors = matchDailyAnchors(root);
    expect(anchors.map((a) => a.textContent)).toEqual(['refer', 'tokyo', 'quiz']);
  });

  it('returns an empty array while only nav links (no form code) are present', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="grid">
        <a href="https://rewards.bing.com/redeem">x</a>
        <a href="https://www.bing.com/">y</a>
      </div>`;
    expect(matchDailyAnchors(root)).toEqual([]);
  });
});

describe('waitForDailyAnchors', () => {
  const CARD = '<a href="https://www.bing.com/search?q=a&form=x">card</a>';

  function freshGrid(): HTMLElement {
    document.body.innerHTML = '<div class="grid"></div>';
    return document.querySelector<HTMLElement>('.grid')!;
  }

  it('returns the whole set when its cards render one after another', async () => {
    const grid = freshGrid();
    const pending = waitForDailyAnchors({ timeoutMs: 1000, quietMs: 60, maxSettleMs: 1000 });

    grid.insertAdjacentHTML('beforeend', CARD);
    setTimeout(() => grid.insertAdjacentHTML('beforeend', CARD), 30);
    setTimeout(() => grid.insertAdjacentHTML('beforeend', CARD), 80);

    expect(await pending).toHaveLength(3);
  });

  it('returns the cards that replaced the first ones, not the removed ones', async () => {
    const grid = freshGrid();
    grid.innerHTML = CARD;
    const pending = waitForDailyAnchors({ timeoutMs: 1000, quietMs: 60, maxSettleMs: 1000 });

    setTimeout(() => { grid.innerHTML = CARD; }, 20);

    expect((await pending).every((anchor) => anchor.isConnected)).toBe(true);
  });

  it('stops waiting when the cards never stop changing', async () => {
    const grid = freshGrid();
    grid.innerHTML = CARD;
    const timer = setInterval(() => grid.insertAdjacentHTML('beforeend', CARD), 5);

    const found = await waitForDailyAnchors({ timeoutMs: 1000, quietMs: 20, maxSettleMs: 100 });
    clearInterval(timer);

    expect(found.length).toBeGreaterThan(0);
  });

  it('returns nothing on a day without a set', async () => {
    freshGrid();
    expect(await waitForDailyAnchors({ timeoutMs: 20, quietMs: 10, maxSettleMs: 20 })).toEqual([]);
  });
});
