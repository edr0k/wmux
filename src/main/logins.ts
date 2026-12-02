// Fork: login profiles. A profile is one folder per tool under
// %APPDATA%\wmux\logins\<name>, handed to a terminal through each tool's own
// config-dir variable, so a project (or one workspace) can run Claude, gh,
// Codex and gcloud signed in as a different account. No profile = the
// system's normal logins, untouched.
import fs from 'fs';
import os from 'os';
import path from 'path';

const NAME_RE = /^[\p{L}\p{N} _.-]{1,40}$/u;

export function isValidLoginName(name: unknown): name is string {
  return typeof name === 'string' && NAME_RE.test(name) && !name.includes('..') && name.trim() === name && name !== '';
}

interface Roots { appData: string; home: string }

const defaultRoots = (): Roots => ({
  appData: process.env.APPDATA || path.join(os.homedir(), '.config'),
  home: os.homedir(),
});

function copyIfMissing(from: string, to: string): void {
  try { if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to); } catch { /* optional file */ }
}

/** A directory junction (no admin needed on Windows) so the profile shares it with the normal login. */
function linkIfMissing(from: string, to: string): void {
  try { if (fs.existsSync(from) && !fs.existsSync(to)) fs.symlinkSync(from, to, 'junction'); } catch { /* optional dir */ }
}

/**
 * Create the profile's folders on first use. Claude's settings and CLAUDE.md
 * are copied, and its skills/plugins/agents/commands are shared by junction,
 * so the profile behaves like the normal setup except for the account.
 * shortcut: settings.json is copied once, so later edits to ~/.claude/settings.json do not reach the profile; sync it if that bites.
 */
export function prepareLogin(name: string, roots: Roots = defaultRoots()): Record<string, string> {
  const root = path.join(roots.appData, 'wmux', 'logins', name);
  const dirs = {
    claude: path.join(root, 'claude'),
    codex: path.join(root, 'codex'),
    gh: path.join(root, 'gh'),
    gcloud: path.join(root, 'gcloud'),
  };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

  const baseClaude = path.join(roots.home, '.claude');
  copyIfMissing(path.join(baseClaude, 'settings.json'), path.join(dirs.claude, 'settings.json'));
  copyIfMissing(path.join(baseClaude, 'CLAUDE.md'), path.join(dirs.claude, 'CLAUDE.md'));
  for (const sub of ['skills', 'plugins', 'agents', 'commands']) {
    linkIfMissing(path.join(baseClaude, sub), path.join(dirs.claude, sub));
  }
  const baseCodex = path.join(roots.home, '.codex');
  copyIfMissing(path.join(baseCodex, 'config.toml'), path.join(dirs.codex, 'config.toml'));
  copyIfMissing(path.join(baseCodex, 'AGENTS.md'), path.join(dirs.codex, 'AGENTS.md'));

  return {
    CLAUDE_CONFIG_DIR: dirs.claude,
    CODEX_HOME: dirs.codex,
    GH_CONFIG_DIR: dirs.gh,
    CLOUDSDK_CONFIG: dirs.gcloud,
  };
}

const prepared = new Set<string>();

/** Env for a terminal of this profile; {} for no profile or an invalid name. */
export function loginEnv(name: unknown): Record<string, string> {
  if (!isValidLoginName(name)) return {};
  try {
    const env = prepareLogin(name);
    if (!prepared.has(name)) {
      prepared.add(name);
      // Keep the sidebar's agent status working inside the profile too.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { ensureClaudeHooks } = require('./claude-context') as typeof import('./claude-context');
      ensureClaudeHooks(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'));
    }
    return env;
  } catch (err) {
    console.warn('[wmux] login profile setup failed:', err);
    return {};
  }
}
