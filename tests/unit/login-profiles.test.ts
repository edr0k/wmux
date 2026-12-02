import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { isValidLoginName, prepareLogin } from '../../src/main/logins';
import { loginFor } from '../../src/renderer/utils/login-profile';

describe('fork login profiles', () => {
  it('builds per-tool dirs, copies Claude settings and shares skills', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wmux-login-'));
    const home = path.join(tmp, 'home');
    fs.mkdirSync(path.join(home, '.claude', 'skills'), { recursive: true });
    fs.writeFileSync(path.join(home, '.claude', 'settings.json'), '{"a":1}');
    const env = prepareLogin('trabalho', { appData: path.join(tmp, 'appdata'), home });
    expect(env.CLAUDE_CONFIG_DIR).toBe(path.join(tmp, 'appdata', 'wmux', 'logins', 'trabalho', 'claude'));
    expect(Object.keys(env).sort()).toEqual(['CLAUDE_CONFIG_DIR', 'CLOUDSDK_CONFIG', 'CODEX_HOME', 'GH_CONFIG_DIR']);
    expect(fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf-8')).toBe('{"a":1}');
    expect(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'skills'))).toBe(true);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('rejects names that could escape the folder', () => {
    expect(isValidLoginName('pessoal')).toBe(true);
    for (const bad of ['..', '../x', 'a/b', 'a\b', '', ' x', 7]) expect(isValidLoginName(bad)).toBe(false);
  });

  it('workspace choice beats project, empty string forces the system login', () => {
    const p = { Vibra: 'trabalho' };
    expect(loginFor({ project: 'Vibra' }, p)).toBe('trabalho');
    expect(loginFor({ project: 'Vibra', login: 'pessoal' }, p)).toBe('pessoal');
    expect(loginFor({ project: 'Vibra', login: '' }, p)).toBeUndefined();
    expect(loginFor({ project: 'Outro' }, p)).toBeUndefined();
  });
});
