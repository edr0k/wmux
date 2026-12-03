// Fork: this PC's scheduled routines for the sidebar "Rotinas" section.
//  - Claude Desktop local tasks: ~/.claude/scheduled-tasks/<name>/SKILL.md
//    (frontmatter name/description, prompt as body; the schedule itself lives
//    in Claude Desktop's own data and is not read here).
//  - Codex automations: ~/.codex/automations/<id>/automation.toml (+ memory.md).
// Read-only: creating and editing stays in each app.
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { RoutineInfo, WmuxRoutine } from '../shared/types';
import { describeSchedule, loadRoutines } from './wmux-routines';

function safeRead(file: string): string | null {
  try { return fs.readFileSync(file, 'utf-8'); } catch { return null; }
}

function subdirs(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));
  } catch { return []; }
}

/** `key: value` pairs of a leading `---` YAML block (flat strings only). */
export function parseFrontmatter(text: string): { meta: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}

/** Top-level `key = "string"` / `key = [..]` values of a flat TOML file. */
export function parseFlatToml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const kv = /^(\w+)\s*=\s*(.*)$/.exec(line);
    if (!kv) continue;
    const raw = kv[2].trim();
    if (raw.startsWith('"')) {
      try { out[kv[1]] = JSON.parse(raw); } catch { out[kv[1]] = raw.slice(1, -1); }
    } else {
      out[kv[1]] = raw;
    }
  }
  return out;
}

/** Short Portuguese reading of the common RRULE shapes; the raw rule otherwise. */
export function describeRrule(rrule: string | undefined): string | undefined {
  if (!rrule) return undefined;
  const p = Object.fromEntries(rrule.split(';').map((kv) => kv.split('=') as [string, string]));
  const hours = p.BYHOUR?.split(',').map((h) => `${h.padStart(2, '0')}:${(p.BYMINUTE ?? '0').padStart(2, '0')}`).join(', ');
  const freq = { DAILY: 'diária', WEEKLY: 'semanal', MONTHLY: 'mensal', HOURLY: 'de hora em hora' }[p.FREQ as string];
  if (!freq) return rrule;
  return hours ? `${freq} · ${hours}` : freq;
}

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n: string | number) => String(n).padStart(2, '0');

/** RRULE BYHOUR × BYMINUTE / BYDAY → wmux times/days (import). */
export function rruleToTimes(rrule: string | undefined): Pick<WmuxRoutine, 'times' | 'days'> {
  const p = Object.fromEntries((rrule ?? '').split(';').map((kv) => kv.split('=') as [string, string]));
  const hours = p.BYHOUR ? p.BYHOUR.split(',') : [];
  const mins = p.BYMINUTE ? p.BYMINUTE.split(',') : ['0'];
  const times = hours.flatMap((h) => mins.map((m) => `${pad(h)}:${pad(m)}`));
  const days = p.BYDAY ? p.BYDAY.split(',').map((d) => DAY_CODES.indexOf(d.replace(/^[-+\d]+/, ''))).filter((d) => d >= 0) : [];
  return { times, days };
}

/** Cron "m h dom mon dow" (plain numbers/lists only) → wmux times/days (import). */
export function cronToTimes(cron: string | undefined): Pick<WmuxRoutine, 'times' | 'days'> {
  const f = (cron ?? '').trim().split(/\s+/);
  if (f.length < 5) return { times: [], days: [] };
  // Plain numbers, lists and ranges ("1-5"); steps and names are not read.
  const list = (s: string) => (/^[\d,-]+$/.test(s)
    ? s.split(',').flatMap((p) => {
      const [a, b] = p.split('-').map(Number);
      return b === undefined ? [String(a)] : Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => String(a + i));
    })
    : []);
  const times = list(f[1]).flatMap((h) => list(f[0]).map((m) => `${pad(h)}:${pad(m)}`));
  const days = f[4] === '*' ? [] : list(f[4]).map((d) => Number(d) % 7);
  return { times, days };
}

/**
 * Claude Desktop keeps each task's schedule in
 * <Claude>\{claude-code-sessions,local-agent-mode-sessions}\<account>\<org>\scheduled-tasks.json
 * as { scheduledTasks: [{ id, displayName, cronExpression | fireAt, enabled, filePath, cwd }] }.
 * <Claude> is %APPDATA%\Claude, or under Packages for the Store build (outside the package
 * the virtualized path is the only real one). Read-only: the app keeps the schedule in
 * memory and overwrites the file, so edits go through Claude Desktop itself.
 */
function claudeDesktopSchedules(): any[] {
  const bases = [path.join(process.env.APPDATA || '', 'Claude')];
  const pkgs = path.join(process.env.LOCALAPPDATA || '', 'Packages');
  try {
    for (const d of fs.readdirSync(pkgs)) {
      if (/^Claude_/i.test(d)) bases.push(path.join(pkgs, d, 'LocalCache', 'Roaming', 'Claude'));
    }
  } catch { /* no Store install */ }
  const roots = bases.flatMap((b) => [path.join(b, 'claude-code-sessions'), path.join(b, 'local-agent-mode-sessions')]);
  const out: any[] = [];
  for (const r of roots) {
    for (const acct of subdirs(r)) {
      for (const org of subdirs(acct)) {
        try {
          const tasks = JSON.parse(fs.readFileSync(path.join(org, 'scheduled-tasks.json'), 'utf-8'))?.scheduledTasks;
          if (Array.isArray(tasks)) out.push(...tasks);
        } catch { /* none */ }
      }
    }
  }
  return out;
}

function claudeRoutines(): RoutineInfo[] {
  const schedules = claudeDesktopSchedules();
  const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'scheduled-tasks');
  return subdirs(root).flatMap((dir): RoutineInfo[] => {
    const file = path.join(dir, 'SKILL.md');
    const text = safeRead(file);
    if (text === null) return [];
    const { meta, body } = parseFrontmatter(text);
    const id = path.basename(dir);
    const entry = schedules.find((s) => s?.id === id);
    const cron: string | undefined = entry?.cronExpression;
    const when = cronToTimes(cron);
    const name = entry?.displayName || meta.name || id;
    const schedule = when.times.length ? describeSchedule(when)
      : entry?.fireAt ? `uma vez · ${new Date(entry.fireAt).toLocaleString()}` : cron;
    return [{
      provider: 'claude',
      id,
      name,
      description: meta.description,
      schedule,
      paused: entry ? entry.enabled === false : undefined,
      filePath: file,
      detail: text,
      importable: { name, prompt: body.trim(), agent: 'claude', cwd: entry?.cwd, ...when },
    }];
  });
}

function codexRoutines(): RoutineInfo[] {
  const root = path.join(os.homedir(), '.codex', 'automations');
  return subdirs(root).flatMap((dir): RoutineInfo[] => {
    const text = safeRead(path.join(dir, 'automation.toml'));
    if (text === null) return [];
    const t = parseFlatToml(text);
    const memory = safeRead(path.join(dir, 'memory.md'));
    const schedule = describeRrule(t.rrule);
    const paused = /paused/i.test(t.status ?? '');
    const detail = [
      `# ${t.name || path.basename(dir)}`,
      '',
      `- **Codex** · ${t.kind ?? 'automation'}${paused ? ' · pausada' : ''}`,
      schedule ? `- **Agenda:** ${schedule} (\`${t.rrule}\`)` : '',
      t.cwds ? `- **Pasta:** ${t.cwds}` : '',
      '',
      '## Prompt',
      '',
      t.prompt ?? '',
      memory ? `\n## Memória da última execução\n\n${memory.replace(/^# .*\r?\n/, '')}` : '',
    ].filter((l) => l !== null).join('\n');
    return [{
      provider: 'codex',
      id: t.id || path.basename(dir),
      name: t.name || path.basename(dir),
      schedule,
      paused,
      detail,
      importable: {
        name: t.name || path.basename(dir), prompt: t.prompt ?? '', agent: 'codex',
        cwd: t.cwds?.match(/"([^"]+)"/)?.[1], ...rruleToTimes(t.rrule),
      },
    }];
  });
}

function wmuxRoutines(): RoutineInfo[] {
  return loadRoutines().map((r) => ({
    provider: 'wmux',
    id: r.id,
    name: r.name,
    schedule: describeSchedule(r),
    paused: !r.enabled,
    routine: r,
    detail: `# ${r.name}

- **${r.agent === 'codex' ? 'Codex' : 'Claude'}** · ${describeSchedule(r)}${r.enabled ? '' : ' · pausada'}
- **Onde:** ${r.target === 'workspace' ? `workspace "${r.workspaceTitle ?? '?'}"` : `novo workspace${r.project ? ` no projeto ${r.project}` : ''}`}

## Prompt

${r.prompt}`,
  }));
}

export function listRoutines(): RoutineInfo[] {
  return [...wmuxRoutines(), ...claudeRoutines(), ...codexRoutines()];
}

/** Pause/resume a Codex automation by rewriting its `status` line; the rest of the file is left as is. */
export function setCodexPaused(id: string, paused: boolean): boolean {
  if (!/^[\w-]+$/.test(id)) return false;
  const file = path.join(os.homedir(), '.codex', 'automations', id, 'automation.toml');
  const text = safeRead(file);
  if (text === null || !/^status\s*=/m.test(text)) return false;
  fs.writeFileSync(file, text.replace(/^status\s*=.*$/m, `status = "${paused ? 'PAUSED' : 'ACTIVE'}"`), 'utf-8');
  return true;
}
