import { describe, it, expect } from 'vitest';
import { parseNotebook, serializeNotebook, splitSource, blankNotebook, wantsCellIds } from '../../src/renderer/components/Notebook/notebook-model';
import { pythonRunCommand } from '../../src/renderer/components/Code/run-python';

const NB = JSON.stringify({
  cells: [
    { cell_type: 'markdown', id: 'm1', metadata: {}, source: ['# Title\n', 'text'] },
    { cell_type: 'code', id: 'c1', metadata: { tags: ['x'] }, execution_count: 3, source: 'print(1)', outputs: [{ output_type: 'stream', name: 'stdout', text: ['1\n'] }] },
  ],
  metadata: { kernelspec: { name: 'python3' } },
  nbformat: 4,
  nbformat_minor: 5,
});

describe('notebook-model', () => {
  it('splits source the nbformat way', () => {
    expect(splitSource('a\nb\n')).toEqual(['a\n', 'b\n']);
    expect(splitSource('a\n\nb')).toEqual(['a\n', '\n', 'b']);
    expect(splitSource('')).toEqual([]);
  });

  it('round-trips cells, outputs and metadata', () => {
    const nb = parseNotebook(NB);
    expect(nb.cells.map((c) => [c.type, c.source, c.count])).toEqual([['markdown', '# Title\ntext', null], ['code', 'print(1)', 3]]);
    const back = JSON.parse(serializeNotebook(nb));
    const orig = JSON.parse(NB);
    expect(back.metadata).toEqual(orig.metadata);
    expect(back.cells[1]).toMatchObject({ id: 'c1', metadata: { tags: ['x'] }, execution_count: 3, outputs: orig.cells[1].outputs, source: ['print(1)'] });
    expect(back.cells[0]).not.toHaveProperty('outputs');
  });

  it('rejects non-notebooks; blank notebook wants ids', () => {
    expect(() => parseNotebook('{}')).toThrow();
    expect(wantsCellIds(blankNotebook())).toBe(true);
  });

  it('quotes the run command', () => {
    expect(pythonRunCommand('C:\\a b\\x.py')).toBe('python "C:\\a b\\x.py"');
  });
});

import { looksLikeLink } from '../../src/renderer/utils/terminal-right-click';
describe('looksLikeLink (right-click never pastes on a link)', () => {
  it('spots paths and URLs, not plain words', () => {
    for (const s of ['https://x.com/a', 'C:\\dev\\a.py', '(./src/x.ts)', 'notes.md,', '~/a/b', 'src/a/b.json']) expect(looksLikeLink(s)).toBe(true);
    for (const s of ['', 'hello', 'v2.70', 'e.g.', '42']) expect(looksLikeLink(s)).toBe(false);
  });
});
