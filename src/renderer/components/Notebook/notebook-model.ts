// Fork: .ipynb ⇄ editable cells. Pure so the round trip is testable.
// Everything we do not edit (notebook/cell metadata, attachments, unknown
// fields) is carried through untouched.

export type CellType = 'code' | 'markdown' | 'raw';

export interface NbCell {
  key: string;
  type: CellType;
  source: string;
  outputs: any[];
  count: number | null;
  /** The cell as read, minus what we own — re-emitted on save. */
  rest: Record<string, unknown>;
}

export interface Notebook {
  /** Top-level fields other than `cells`. */
  rest: Record<string, unknown>;
  cells: NbCell[];
}

let seq = 0;
export const newKey = (): string => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

const joinSource = (s: unknown): string => (Array.isArray(s) ? s.join('') : typeof s === 'string' ? s : '');

/** nbformat's on-disk form: lines with their newline kept, last one without. */
export function splitSource(text: string): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  return lines.map((l, i) => (i < lines.length - 1 ? l + '\n' : l)).filter((l) => l !== '');
}

export function parseNotebook(raw: string): Notebook {
  const nb = JSON.parse(raw);
  if (!nb || typeof nb !== 'object' || !Array.isArray(nb.cells)) throw new Error('not a notebook');
  const { cells, ...rest } = nb;
  return {
    rest,
    cells: cells.map((c: any): NbCell => {
      const { cell_type, source, outputs, execution_count, ...cellRest } = c ?? {};
      return {
        key: newKey(),
        type: cell_type === 'markdown' || cell_type === 'raw' ? cell_type : 'code',
        source: joinSource(source),
        outputs: Array.isArray(outputs) ? outputs : [],
        count: typeof execution_count === 'number' ? execution_count : null,
        rest: cellRest,
      };
    }),
  };
}

export function emptyCell(type: CellType, withId: boolean): NbCell {
  return { key: newKey(), type, source: '', outputs: [], count: null, rest: withId ? { id: newKey(), metadata: {} } : { metadata: {} } };
}

/** nbformat ≥ 4.5 requires a cell id. */
export const wantsCellIds = (nb: Notebook): boolean =>
  Number(nb.rest.nbformat) > 4 || (Number(nb.rest.nbformat) === 4 && Number(nb.rest.nbformat_minor) >= 5);

export function serializeNotebook(nb: Notebook): string {
  const cells = nb.cells.map((c) => {
    const base: Record<string, unknown> = { cell_type: c.type, ...c.rest, source: splitSource(c.source) };
    if (!('metadata' in base)) base.metadata = {};
    if (c.type === 'code') {
      base.execution_count = c.count;
      base.outputs = c.outputs;
    }
    return base;
  });
  // Jupyter writes indent 1 and a trailing newline; matching it keeps diffs small.
  return JSON.stringify({ ...nb.rest, cells }, null, 1) + '\n';
}

export const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

/** A fresh notebook for an empty file. */
export function blankNotebook(): Notebook {
  return {
    rest: {
      metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } },
      nbformat: 4,
      nbformat_minor: 5,
    },
    cells: [emptyCell('code', true)],
  };
}
