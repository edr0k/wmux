import { describe, expect, it } from 'vitest';
import { applyWmuxStatusLine, parseCodexRateLimits, removeWmuxStatusLine } from '../../src/main/usage';

describe('fork usage meter', () => {
  it('registers the statusLine tap only when the user has none', () => {
    expect(applyWmuxStatusLine({}, 'C:/w/wmux-statusline.js').statusLine.command).toBe('node "C:/w/wmux-statusline.js"');
    const mine = { statusLine: { type: 'command', command: 'my.ps1' } };
    expect(applyWmuxStatusLine(mine, 'x/wmux-statusline.js')).toBe(mine);
    expect(removeWmuxStatusLine(mine)).toBe(mine);
    expect(removeWmuxStatusLine(applyWmuxStatusLine({ a: 1 }, 'x/wmux-statusline.js'))).toEqual({ a: 1 });
  });

  it('reads the last Codex rate_limits and shows a reset window as 0% and hides an all-reset reading', () => {
    const line = (pct: number, resets: number) => JSON.stringify({ timestamp: '2026-10-19T02:16:58Z', payload: { type: 'token_count',
      rate_limits: { primary: { used_percent: pct, window_minutes: 300, resets_at: resets }, secondary: { used_percent: 9, window_minutes: 10080, resets_at: 50 } } } });
    const u = parseCodexRateLimits([line(1, 999), line(42, 999), ''].join('\n'), 100);
    expect(u?.windows).toEqual([{ label: '5h', usedPercent: 42, resetsAt: 999 }, { label: '7d', usedPercent: 0, resetsAt: null }]);
    expect(parseCodexRateLimits(line(42, 10), 100)).toBeNull();
  });
});
