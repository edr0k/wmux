#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// Fork: Claude Code statusLine tap. Claude Code pipes the statusline JSON
// (which carries rate_limits.five_hour / seven_day for subscription accounts)
// to this script; it saves only the limits so wmux can show plan usage, and
// prints nothing, so no status line appears in Claude Code.
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const os_1 = __importDefault(require("os"));
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
    try {
        const data = JSON.parse(input);
        const rl = data && data.rate_limits;
        if (rl && typeof rl === 'object') {
            const pick = (w) => (w && typeof w.used_percentage === 'number'
                ? { usedPercent: w.used_percentage, resetsAt: typeof w.resets_at === 'number' ? w.resets_at : null }
                : null);
            const out = { provider: 'claude', fiveHour: pick(rl.five_hour), sevenDay: pick(rl.seven_day), updatedAt: Date.now() };
            const dir = path_1.default.join(process.env.APPDATA || path_1.default.join(os_1.default.homedir(), '.config'), 'wmux', 'usage');
            fs_1.default.mkdirSync(dir, { recursive: true });
            const file = path_1.default.join(dir, 'claude.json');
            fs_1.default.writeFileSync(file + '.tmp', JSON.stringify(out));
            fs_1.default.renameSync(file + '.tmp', file);
        }
    }
    catch { /* never break Claude Code's UI */ }
    process.stdout.write('');
});
