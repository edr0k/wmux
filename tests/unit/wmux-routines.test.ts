import { describe, expect, it } from 'vitest';
import { describeSchedule, dueSlot, sanitizeRoutine } from '../../src/main/wmux-routines';
import { cronToTimes, rruleToTimes } from '../../src/main/routines';

const base = sanitizeRoutine({ id: 'r1', name: 'x', prompt: 'oi', times: ['09:00', '13:30'], days: [] });

describe('fork wmux routines', () => {
  it('fires a slot once, within 10 minutes, on the chosen days only', () => {
    const at = (h: number, m: number, d = 2) => new Date(2026, 11, d, h, m); // 2 dez 2026 = quarta (3)
    const slot = at(9, 0).getTime();
    expect(dueSlot(base, at(9, 5))).toBe(slot);
    expect(dueSlot({ ...base, lastRun: slot }, at(9, 5))).toBeNull();
    expect(dueSlot(base, at(9, 15))).toBeNull();
    expect(dueSlot(base, at(8, 59))).toBeNull();
    expect(dueSlot({ ...base, days: [1] }, at(9, 5))).toBeNull();
    expect(dueSlot({ ...base, days: [3] }, at(9, 5))).toBe(slot);
    expect(dueSlot({ ...base, enabled: false }, at(9, 5))).toBeNull();
  });

  it('drops invalid times and days coming over IPC', () => {
    const r = sanitizeRoutine({ times: ['25:00', '7:05', 'x'], days: [9, 1], agent: 'rm -rf', target: 'evil' });
    expect(r.times).toEqual(['7:05']);
    expect(r.days).toEqual([1]);
    expect(r.agent).toBe('claude');
    expect(r.target).toBe('new');
    expect(describeSchedule({ times: ['09:00'], days: [1, 3] })).toBe('seg, qua · 09:00');
  });

  it('converts Codex rrule and cron into times/days for import', () => {
    expect(rruleToTimes('FREQ=WEEKLY;BYDAY=MO,WE;BYHOUR=9,13;BYMINUTE=0')).toEqual({ times: ['09:00', '13:00'], days: [1, 3] });
    expect(cronToTimes('30 8 * * 1,5')).toEqual({ times: ['08:30'], days: [1, 5] });
    expect(cronToTimes('15 9 * * 1-3')).toEqual({ times: ['09:15'], days: [1, 2, 3] });
    expect(cronToTimes('*/5 * * * *')).toEqual({ times: [], days: [] });
  });
});
