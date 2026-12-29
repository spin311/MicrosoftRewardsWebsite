import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { StorageValues } from '@/entrypoints/enums/storageValues';
import { setStorageItem } from '@/entrypoints/hooks/useStorage';
import bingResult from '@/entrypoints/bingResult.content';

const assign = vi.fn();

async function visit(search: string): Promise<void> {
    vi.stubGlobal('location', { search, assign });
    document.body.innerHTML = '<div id="b_results"><li class="b_algo"><h2><a href="https://example.com/">First</a></h2></li></div>';
    const done = bingResult.main({} as never);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
}

beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    assign.mockClear();
    delete (window as { _marFirstResultClicked?: boolean })._marFirstResultClicked;
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it('opens the first result on a marked search while the setting is on', async () => {
    await setStorageItem('openFirstResult', true, StorageValues.SYNC);
    await visit('?q=cats&marAuto=1');
    expect(assign).toHaveBeenCalledWith('https://example.com/');
});

it.each([[false, '?q=cats&marAuto=1'], [undefined, '?q=cats&marAuto=1'], [true, '?q=cats']])('stays on the results page (setting %s, %s)', async (setting, search) => {
    if (setting !== undefined) await setStorageItem('openFirstResult', setting, StorageValues.SYNC);
    await visit(search);
    expect(assign).not.toHaveBeenCalled();
});
