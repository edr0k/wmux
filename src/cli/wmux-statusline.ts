#!/usr/bin/env node
// Fork: Claude Code statusLine tap. Claude Code pipes the statusline JSON
// (which carries rate_limits.five_hour / seven_day for subscription accounts)
// to this script; it saves only the limits so wmux can show plan usage, and
// prints nothing, so no status line appears in Claude Code.
import fs from 'fs';
import path from 'path';
import os from 'os';

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c: string) => { input += c; });
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const rl = data && data.rate_limits;
    if (rl && typeof rl === 'object') {
      const pick = (w: any) => (w && typeof w.used_percentage === 'number'
        ? { usedPercent: w.used_percentage, resetsAt: typeof w.resets_at === 'number' ? w.resets_at : null }
        : null);
      const out = { provider: 'claude', fiveHour: pick(rl.five_hour), sevenDay: pick(rl.seven_day), updatedAt: Date.now() };
      const dir = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'wmux', 'usage');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'claude.json');
      fs.writeFileSync(file + '.tmp', JSON.stringify(out));
      fs.renameSync(file + '.tmp', file);
    }
  } catch { /* never break Claude Code's UI */ }
  process.stdout.write('');
});
