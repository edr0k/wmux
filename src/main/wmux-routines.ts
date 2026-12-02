// Fork: routines wmux schedules itself. Stored in %APPDATA%\wmux\routines.json;
// while wmux runs, a 30 s tick fires each due one by asking a window to open a
// terminal (new workspace, or a new pane in a chosen workspace) that starts
// `claude` / `codex` with the routine's prompt. Missed runs (wmux closed) are
// skipped, not replayed: only a slot from the last 10 minutes fires.
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { WmuxRoutine } from '../shared/types';

const CATCH_UP_MS = 10 * 60_000;

function root(): string {
  return path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'wmux');
}
const storeFile = () => path.join(root(), 'routines.json');

export function loadRoutines(): WmuxRoutine[] {
  try {
    const list = JSON.parse(fs.readFileSync(storeFile(), 'utf-8'));
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === 'string') : [];
  } catch { return []; }
}

function saveAll(list: WmuxRoutine[]): void {
  fs.mkdirSync(root(), { recursive: true });
  const tmp = `${storeFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf-8');
  fs.renameSync(tmp, storeFile());
}

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Only the fields a routine may carry, with times/days validated (it comes over IPC). */
export function sanitizeRoutine(r: any): WmuxRoutine {
  const times = (Array.isArray(r?.times) ? r.times : []).map(String).filter((t: string) => TIME_RE.test(t));
  const days = (Array.isArray(r?.days) ? r.days : []).map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6);
  return {
    id: typeof r?.id === 'string' && r.id ? r.id : `rt-${Date.now().toString(36)}`,
    name: String(r?.name ?? '').slice(0, 120) || 'Rotina',
    prompt: String(r?.prompt ?? ''),
    agent: r?.agent === 'codex' ? 'codex' : 'claude',
    enabled: r?.enabled !== false,
    times,
    days,
    target: r?.target === 'workspace' ? 'workspace' : 'new',
    project: typeof r?.project === 'string' && r.project ? r.project : undefined,
    cwd: typeof r?.cwd === 'string' && r.cwd ? r.cwd : undefined,
    workspaceTitle: typeof r?.workspaceTitle === 'string' && r.workspaceTitle ? r.workspaceTitle : undefined,
    lastRun: typeof r?.lastRun === 'number' ? r.lastRun : undefined,
  };
}

export function upsertRoutine(input: unknown): WmuxRoutine[] {
  const r = sanitizeRoutine(input);
  const list = loadRoutines();
  const i = list.findIndex((x) => x.id === r.id);
  if (i >= 0) list[i] = { ...r, lastRun: list[i].lastRun };
  else list.push(r);
  saveAll(list);
  return list;
}

export function deleteRoutine(id: string): WmuxRoutine[] {
  const list = loadRoutines().filter((r) => r.id !== id);
  saveAll(list);
  return list;
}

/** The slot (ms) this routine is due for at `now`, or null. Pure, for tests. */
export function dueSlot(r: WmuxRoutine, now: Date): number | null {
  if (!r.enabled || !r.prompt.trim()) return null;
  if (r.days.length && !r.days.includes(now.getDay())) return null;
  let due: number | null = null;
  for (const t of r.times) {
    const m = TIME_RE.exec(t);
    if (!m) continue;
    const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2])).getTime();
    const age = now.getTime() - slot;
    if (age >= 0 && age < CATCH_UP_MS && (r.lastRun ?? 0) < slot) due = Math.max(due ?? 0, slot);
  }
  return due;
}

/** Short Portuguese reading: "seg, qua · 09:00, 13:00". */
export function describeSchedule(r: Pick<WmuxRoutine, 'times' | 'days'>): string {
  const names = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const days = r.days.length === 0 || r.days.length === 7 ? 'diária' : [...r.days].sort().map((d) => names[d]).join(', ');
  return r.times.length ? `${days} · ${r.times.join(', ')}` : 'sem horário';
}

/** The prompt goes through a file, so quotes and newlines never meet the shell's parser. */
function promptFile(r: WmuxRoutine): string {
  const dir = path.join(root(), 'routines');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${r.id.replace(/[^\w-]/g, '_')}.md`);
  fs.writeFileSync(file, r.prompt, 'utf-8');
  return file;
}

/**
 * The command line typed into the routine's terminal.
 * shortcut: PowerShell syntax only (the default shell); a cmd/bash default shell gets a broken line, add per-shell quoting if that matters.
 */
export function routineCommand(r: WmuxRoutine): string {
  const file = promptFile(r).replace(/'/g, "''");
  return `${r.agent} (Get-Content -Raw -LiteralPath '${file}')`;
}

export interface RoutineFire { routine: WmuxRoutine; command: string }

/** Mark a routine as run at `slot` and build what the renderer needs to start it. */
export function fireRoutine(id: string, slot = Date.now()): RoutineFire | null {
  const list = loadRoutines();
  const r = list.find((x) => x.id === id);
  if (!r) return null;
  r.lastRun = slot;
  saveAll(list);
  return { routine: r, command: routineCommand(r) };
}

export function startRoutineScheduler(send: (fire: RoutineFire) => boolean): () => void {
  const tick = () => {
    const now = new Date();
    for (const r of loadRoutines()) {
      const slot = dueSlot(r, now);
      if (slot === null) continue;
      const fire = fireRoutine(r.id, slot);
      if (fire && !send(fire)) console.warn(`[wmux] routine ${r.id} due but no window to run it`);
    }
  };
  const timer = setInterval(tick, 30_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
