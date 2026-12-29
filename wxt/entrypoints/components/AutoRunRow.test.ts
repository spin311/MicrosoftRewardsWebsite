import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fakeBrowser } from 'wxt/testing';
import AutoRunRow from './AutoRunRow';
import { getStorageItem } from '@/entrypoints/hooks/useStorage';
import { StorageValues } from '@/entrypoints/enums/storageValues';

// Tells React these renders run inside act(), so state updates flush synchronously.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

function trigger(): HTMLButtonElement {
    return host.querySelector('button.window-trigger')!;
}

function panel(): HTMLElement {
    return host.querySelector<HTMLElement>('[role="group"]')!;
}

function switchInput(): HTMLInputElement {
    return host.querySelector<HTMLInputElement>('#autoRun')!;
}

function timeInputs(): HTMLInputElement[] {
    return [...host.querySelectorAll<HTMLInputElement>('input[type="time"]')];
}

function isPanelShown(): boolean {
    return trigger().getAttribute('aria-expanded') === 'true' && !panel().hidden;
}

function click(element: HTMLElement): void {
    act(() => element.click());
}

function setValue(input: HTMLInputElement, value: string): void {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

function pointerDownOn(target: EventTarget): void {
    act(() => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
}

function pressEscape(): void {
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
}

describe('AutoRunRow', () => {
    beforeEach(async () => {
        fakeBrowser.reset();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        await act(async () => root.render(createElement(AutoRunRow)));
        await settle();
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('starts closed with the clock control and the auto-run switch', () => {
        expect(trigger().getAttribute('aria-label')).toBe('Auto-run time window');
        expect(trigger().getAttribute('aria-expanded')).toBe('false');
        expect(switchInput().checked).toBe(true);
        expect(isPanelShown()).toBe(false);
    });

    it('opens the time window panel with the all-day default', () => {
        click(trigger());

        expect(isPanelShown()).toBe(true);
        expect(trigger().getAttribute('aria-controls')).toBe(panel().id);
        expect(timeInputs().map((input) => input.value)).toEqual(['00:00', '00:00']);
        expect(panel().textContent).toContain('Auto-run time window');
    });

    it('saves both times and warns when the end is before the start', async () => {
        click(trigger());
        const [start, end] = timeInputs();

        setValue(start, '17:00');
        setValue(end, '08:00');
        await settle();

        expect(await getStorageItem('autoRunStart', StorageValues.SYNC)).toBe('17:00');
        expect(await getStorageItem('autoRunEnd', StorageValues.SYNC)).toBe('08:00');
        expect(panel().textContent).toContain('End time must be later than start time.');
        expect(start.getAttribute('aria-invalid')).toBe('true');
    });

    it('accepts a normal window without a warning', async () => {
        click(trigger());
        const [start, end] = timeInputs();

        setValue(start, '08:00');
        setValue(end, '17:00');
        await settle();

        expect(await getStorageItem('autoRunStart', StorageValues.SYNC)).toBe('08:00');
        expect(await getStorageItem('autoRunEnd', StorageValues.SYNC)).toBe('17:00');
        expect(panel().textContent).not.toContain('End time must be later than start time.');
        expect(start.getAttribute('aria-invalid')).toBe('false');
    });

    it('still saves the auto-run switch', async () => {
        click(switchInput());
        await settle();

        expect(await getStorageItem('autoRun', StorageValues.SYNC)).toBe(false);
    });

    it('closes on Escape and puts focus back on the clock control', () => {
        click(trigger());
        timeInputs()[0].focus();

        pressEscape();

        expect(isPanelShown()).toBe(false);
        expect(document.activeElement).toBe(trigger());
    });

    it('closes on a click outside, but not on a click inside the panel', () => {
        click(trigger());

        pointerDownOn(panel());
        expect(isPanelShown()).toBe(true);

        pointerDownOn(document.body);
        expect(isPanelShown()).toBe(false);
    });
});
