import { describe, expect, it } from 'vitest';
import { describeRrule, parseFlatToml, parseFrontmatter } from '../../src/main/routines';

describe('fork routines', () => {
  it('reads Codex automation.toml fields', () => {
    const t = parseFlatToml('version = 1\nname = "Alerta \\"x\\""\nstatus = "PAUSED"\ncwds = ["G:\\Life"]\n');
    expect(t).toMatchObject({ name: 'Alerta "x"', status: 'PAUSED', cwds: '["G:\\Life"]' });
  });
  it('describes common RRULEs and falls back to the raw rule', () => {
    expect(describeRrule('FREQ=DAILY;BYHOUR=9,13;BYMINUTE=0')).toBe('diária · 09:00, 13:00');
    expect(describeRrule('FREQ=MONTHLY;BYSETPOS=-1')).toBe('mensal');
    expect(describeRrule('FREQ=YEARLY')).toBe('FREQ=YEARLY');
    expect(describeRrule(undefined)).toBeUndefined();
  });
  it('splits SKILL.md frontmatter', () => {
    expect(parseFrontmatter('---\nname: Revisão\ndescription: "diária"\n---\nPrompt')).toEqual({ meta: { name: 'Revisão', description: 'diária' }, body: 'Prompt' });
  });
});
