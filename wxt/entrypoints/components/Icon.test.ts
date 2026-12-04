import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Icon from './Icon';
import InfoTip from './InfoTip';

// Tells React these renders run inside act(), so state updates flush synchronously.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function render(element: ReactElement): void {
  act(() => root.render(element));
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Icon', () => {
  it('is decorative: hidden from screen readers and never a tab stop', () => {
    render(createElement(Icon, { name: 'heart' }));

    const svg = host.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('draws in the surrounding text colour, 12px unless sized', () => {
    render(createElement(Icon, { name: 'gift' }));
    const svg = host.querySelector('svg')!;
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.getAttribute('width')).toBe('12');

    render(createElement(Icon, { name: 'gift', size: 20 }));
    expect(host.querySelector('svg')!.getAttribute('width')).toBe('20');
    expect(host.querySelector('svg')!.getAttribute('height')).toBe('20');
  });
});

describe('InfoTip', () => {
  it('is a button named by its text, which also feeds the tooltip', () => {
    render(createElement(InfoTip, { text: 'Runs once a day.' }));

    const button = host.querySelector('button')!;
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Runs once a day.');
    expect(button.getAttribute('data-tooltip')).toBe('Runs once a day.');
  });

  it('shows an icon rather than a text glyph', () => {
    render(createElement(InfoTip, { text: 'Runs once a day.' }));

    const button = host.querySelector('button')!;
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});
