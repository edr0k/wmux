import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyTranscriptCwds, findTranscriptCwd, readTranscriptCwd } from '../../src/main/claude-resume';

const ID = '00c9af95-f06c-445c-80fc-a32437f1cd24';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wmux-cwd-'));
afterAll(() => fs.rmSync(home, { recursive: true, force: true }));

const leaf = (...surfaces: object[]) => ({ type: 'leaf', surfaces });
const surf = (extra: object) => ({ id: 's', type: 'terminal', cwd: 'C:\\Users\\me', currentCwd: 'C:\\Users\\me', ...extra });

describe('readTranscriptCwd / findTranscriptCwd', () => {
  it('reads the first cwd, unescaping the JSON string', () => {
    const dir = path.join(home, '.claude', 'projects', 'G--Proj');
    fs.mkdirSync(dir, { recursive: true });
    const lines = [{ type: 'x' }, { cwd: 'G:\\Meu Drive\\Life', x: 1 }, { cwd: 'C:\\other' }];
    fs.writeFileSync(path.join(dir, `${ID}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'));
    expect(findTranscriptCwd(ID, home)).toBe('G:\\Meu Drive\\Life');
  });

  it('returns null for an unknown id, an unsafe id, or a transcript without cwd', () => {
    expect(findTranscriptCwd('11111111-2222-3333-4444-555555555555', home)).toBeNull();
    expect(findTranscriptCwd('../../etc', home)).toBeNull();
    const f = path.join(home, 'no-cwd.jsonl');
    fs.writeFileSync(f, '{"type":"x"}\n');
    expect(readTranscriptCwd(f)).toBeNull();
  });
});

describe('applyTranscriptCwds', () => {
  const resolve = (id: string) => (id === ID ? 'G:\\Life' : null);
  const exists = (dir: string) => dir === 'G:\\Life';

  it('moves a resumable pane to its transcript folder and reports it', () => {
    const { tree, firstCwd } = applyTranscriptCwds(leaf(surf({ claudeSessionId: ID })), resolve, exists);
    expect(tree.surfaces[0]).toMatchObject({ cwd: 'G:\\Life', currentCwd: 'G:\\Life' });
    expect(firstCwd).toBe('G:\\Life');
  });

  it('leaves panes alone without an id, on WSL, or when the folder is gone', () => {
    const input = leaf(
      surf({}),
      surf({ claudeSessionId: ID, claudeSessionHost: 'wsl' }),
      surf({ claudeSessionId: ID }),
    );
    const { tree, firstCwd } = applyTranscriptCwds(input, resolve, () => false);
    expect(tree).toBe(input);
    expect(firstCwd).toBeNull();
  });
});
