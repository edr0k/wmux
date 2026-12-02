// Fork: plan usage for the titlebar meter (Claude + Codex).
//  - Claude: Claude Code only exposes rate limits to a statusLine command, so
//    wmux registers resources/cli/wmux-statusline.js (when the user has no
//    statusLine of their own) and reads the file it writes.
//  - Codex: the newest session rollout carries `rate_limits` on token_count events.
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import type { ProviderUsage, UsageWindow } from '../shared/types';

const STATUSLINE_MARKER = 'wmux-statusline';

/** Pure: set wmux's statusLine unless the user has their own. */
export function applyWmuxStatusLine(settings: any, script: string): any {
  const current = settings?.statusLine;
  if (current && !String(current.command ?? '').includes(STATUSLINE_MARKER)) return settings;
  return { ...settings, statusLine: { type: 'command', command: `node "${script}"` } };
}

/** Pure: take wmux's statusLine back out, leaving a user's own. */
export function removeWmuxStatusLine(settings: any): any {
  if (!String(settings?.statusLine?.command ?? '').includes(STATUSLINE_MARKER)) return settings;
  const { statusLine: _drop, ...rest } = settings;
  return rest;
}

type Labeled = UsageWindow & { label: string };
const expired = (w: Labeled, nowSec: number) => typeof w.resetsAt === 'number' && w.resetsAt < nowSec;

/**
 * A window whose reset time has passed now reads 0% (its usage restarted), so
 * the 5h meter does not vanish between sessions. When every window has reset,
 * the reading is just stale and the provider is hidden.
 */
function current(ws: Array<Labeled | null>, nowSec: number): Labeled[] {
  const valid = ws.filter((w): w is Labeled => !!w && typeof w.usedPercent === 'number');
  if (valid.every((w) => expired(w, nowSec))) return [];
  return valid.map((w) => (expired(w, nowSec) ? { label: w.label, usedPercent: 0, resetsAt: null } : w));
}

function readClaude(nowSec: number): ProviderUsage | null {
  try {
    const file = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'wmux', 'usage', 'claude.json');
    const d = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const windows = current([
      d.fiveHour ? { label: '5h', ...d.fiveHour } : null,
      d.sevenDay ? { label: '7d', ...d.sevenDay } : null,
    ], nowSec);
    return windows.length ? { provider: 'claude', windows, updatedAt: d.updatedAt ?? 0 } : null;
  } catch { return null; }
}

/** Newest file under ~/.codex/sessions/YYYY/MM/DD by name (names sort by date). */
function newestCodexRollout(): string | null {
  const root = path.join(os.homedir(), '.codex', 'sessions');
  let dir = root;
  try {
    for (let depth = 0; depth < 3; depth++) {
      const subs = fs.readdirSync(dir).filter((n) => /^\d+$/.test(n)).sort();
      if (!subs.length) return null;
      dir = path.join(dir, subs[subs.length - 1]);
    }
    const files = fs.readdirSync(dir).filter((n) => n.startsWith('rollout-')).sort();
    return files.length ? path.join(dir, files[files.length - 1]) : null;
  } catch { return null; }
}

export function parseCodexRateLimits(text: string, nowSec: number): ProviderUsage | null {
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"rate_limits"')) continue;
    try {
      const rl = JSON.parse(lines[i])?.payload?.rate_limits;
      if (!rl) continue;
      const toWindow = (w: any): (UsageWindow & { label: string }) | null => {
        if (!w || typeof w.used_percent !== 'number') return null;
        const mins = Number(w.window_minutes) || 0;
        const label = mins >= 1440 ? `${Math.round(mins / 1440)}d` : `${Math.round(mins / 60)}h`;
        return { label, usedPercent: w.used_percent, resetsAt: typeof w.resets_at === 'number' ? w.resets_at : null };
      };
      const windows = current([toWindow(rl.primary), toWindow(rl.secondary)], nowSec);
      const ts = Date.parse(JSON.parse(lines[i])?.timestamp ?? '') || 0;
      return windows.length ? { provider: 'codex', windows, updatedAt: ts } : null;
    } catch { /* skip a torn line */ }
  }
  return null;
}

function readCodex(nowSec: number): ProviderUsage | null {
  const file = newestCodexRollout();
  if (!file) return null;
  try {
    let buf = fs.readFileSync(file);
    if (file.endsWith('.zst')) {
      const z = zlib as any;
      if (typeof z.zstdDecompressSync !== 'function') return null;
      buf = z.zstdDecompressSync(buf);
    }
    return parseCodexRateLimits(buf.toString('utf-8'), nowSec);
  } catch { return null; }
}

export function readUsage(): ProviderUsage[] {
  const nowSec = Date.now() / 1000;
  return [readClaude(nowSec), readCodex(nowSec)].filter((u): u is ProviderUsage => !!u);
}
