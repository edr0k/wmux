import { describe, expect, it, vi } from 'vitest';
import { fitToViewport } from '../../src/renderer/components/Sidebar/fit-viewport';

function menu(top: number, height: number) {
  const el = { style: { top: '' }, getBoundingClientRect: () => ({ top, bottom: top + height }) };
  return el as unknown as HTMLElement;
}

describe('fitToViewport', () => {
  vi.stubGlobal('window', { innerHeight: 500 });
  vi.stubGlobal('getComputedStyle', () => ({ top: '-4px' }));

  it('moves an overflowing menu up to the bottom edge', () => {
    const el = menu(400, 200); // bottom 600, limit 492
    fitToViewport(el);
    expect(el.style.top).toBe('-112px');
  });

  it('never moves it above the top edge', () => {
    const el = menu(100, 900);
    fitToViewport(el);
    expect(el.style.top).toBe('-96px');
  });

  it('leaves a menu that fits alone', () => {
    const el = menu(100, 100);
    fitToViewport(el);
    expect(el.style.top).toBe('');
  });
});
