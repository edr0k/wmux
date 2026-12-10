import type { IBufferLine, ILink, ILinkProvider, Terminal } from '@xterm/xterm';
import { FILE_LINK_PREFIX } from './terminal-links';

export interface FilePathCandidate {
  path: string;
  start: number;
  end: number;
}

export const MAX_CANDIDATES_PER_LINE = 20;

const TOKEN = /[^\s"'`<>|()[\]{}]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
const LINE_SUFFIX = /:\d+(?::\d+)?$/;
const EXTENSION = /\.[A-Za-z0-9_-]*[A-Za-z][A-Za-z0-9_-]*$/;

function trimToken(raw: string): string {
  return raw.replace(TRAILING_PUNCTUATION, '').replace(LINE_SUFFIX, '').replace(TRAILING_PUNCTUATION, '');
}

export function findFilePathCandidates(text: string): FilePathCandidate[] {
  const found: FilePathCandidate[] = [];
  for (const match of text.matchAll(TOKEN)) {
    if (found.length >= MAX_CANDIDATES_PER_LINE) break;
    const raw = match[0];
    if (raw.startsWith('-') || raw.includes('://')) continue;
    const path = trimToken(raw);
    const baseName = path.split(/[\\/]/).pop() ?? '';
    if (!EXTENSION.test(baseName)) continue;
    const start = match.index ?? 0;
    found.push({ path, start, end: start + path.length });
  }
  return found;
}

export function readLineCells(line: IBufferLine, cols: number): { text: string; columns: number[] } {
  let text = '';
  const columns: number[] = [];
  for (let x = 0; x < cols;) {
    const cell = line.getCell(x);
    const chars = cell?.getChars() || ' ';
    for (let i = 0; i < chars.length; i++) columns.push(x);
    text += chars;
    x += cell?.getWidth() || 1;
  }
  return { text, columns };
}

/**
 * Fork: absolute paths (`C:\...`, `~\...`) may hold spaces and are often
 * hard-wrapped by the program that printed them (an agent's TUI breaks a long
 * line and indents the rest). One group per path start; its spans are the
 * readings to try, longest first, and the first that exists wins. A wrap is
 * joined both with and without a space, since the printer may have eaten one.
 */
export interface PathSpan {
  path: string;
  /** [line index, string index] of the first and last character, inclusive. */
  start: [number, number];
  end: [number, number];
}

const ABS_START = /(?<![\w\\/.~-])(?:[A-Za-z]:[\\/]|~[\\/])/g;
const PATH_END = /\.[A-Za-z0-9]{1,10}(?=$|[\s,;:!?)\]'"`>]|\.(?:\s|$))/g;
export const MAX_WRAP_LINES = 3;
const MAX_SPANS_PER_GROUP = 8;

export function findAbsolutePathSpans(lines: string[]): PathSpan[][] {
  const groups: PathSpan[][] = [];
  lines.forEach((text, li) => {
    for (const m of text.matchAll(ABS_START)) {
      const startIdx = m.index ?? 0;
      // Pieces: rest of this line, then the trimmed continuation lines.
      const pieces: Array<{ li: number; from: number; text: string }> = [];
      const first = text.slice(startIdx).trimEnd();
      pieces.push({ li, from: startIdx, text: first });
      for (let k = 1; k < MAX_WRAP_LINES && li + k < lines.length; k++) {
        const next = lines[li + k];
        const body = next.trim();
        if (!body) break;
        pieces.push({ li: li + k, from: next.length - next.trimStart().length, text: body });
      }
      const spans: PathSpan[] = [];
      const seen = new Set<string>();
      for (let n = pieces.length; n >= 1; n--) {
        for (let mask = 0; mask < 1 << (n - 1); mask++) {
          let joined = '';
          const pos: Array<[number, number]> = [];
          for (let p = 0; p < n; p++) {
            if (p > 0 && mask & (1 << (p - 1))) { joined += ' '; pos.push(pos[pos.length - 1]); }
            const pc = pieces[p];
            for (let c = 0; c < pc.text.length; c++) { joined += pc.text[c]; pos.push([pc.li, pc.from + c]); }
          }
          // Characters Windows forbids end the path (a second ':' too).
          const bad = joined.slice(2).search(/[<>"|?*`:]/);
          const limit = bad < 0 ? joined.length : bad + 2;
          const lastPieceStart = joined.length - pieces[n - 1].text.length;
          for (const e of joined.slice(0, limit).matchAll(PATH_END)) {
            const end = (e.index ?? 0) + e[0].length;
            if (n > 1 && end <= lastPieceStart) continue; // a shorter reading covers it
            const path = joined.slice(0, end);
            if (seen.has(path)) continue;
            seen.add(path);
            spans.push({ path, start: pos[0], end: pos[end - 1] });
          }
        }
      }
      spans.sort((a, b) => b.path.length - a.path.length);
      if (spans.length) groups.push(spans.slice(0, MAX_SPANS_PER_GROUP));
    }
  });
  return groups;
}

export interface FileLinkHandlers {
  activate: (event: MouseEvent, uri: string) => void;
  hover?: (event: MouseEvent, uri: string) => void;
  leave?: (event: MouseEvent, uri: string) => void;
}

export function createFileLinkProvider(
  terminal: Pick<Terminal, 'buffer' | 'cols'>,
  exists: (path: string) => Promise<boolean>,
  handlers: FileLinkHandlers,
): ILinkProvider {
  const link = (path: string, range: ILink['range']): ILink => ({
    range,
    text: FILE_LINK_PREFIX + path,
    decorations: { underline: true, pointerCursor: true },
    activate: handlers.activate,
    hover: handlers.hover,
    leave: handlers.leave,
  });
  return {
    provideLinks(bufferLineNumber, callback) {
      const y0 = bufferLineNumber - 1;
      const line = terminal.buffer.active.getLine(y0);
      if (!line) return callback(undefined);
      const { text, columns } = readLineCells(line, terminal.cols);
      // Relative paths: this line only. Absolute ones go through the wrap-aware scan.
      const candidates = findFilePathCandidates(text).filter((c) => !/^(?:[A-Za-z]:[\\/]|~[\\/])/.test(c.path));

      // A window of lines around this one, so a path wrapped onto or off it is seen whole.
      const from = Math.max(0, y0 - (MAX_WRAP_LINES - 1));
      const cells: Array<{ text: string; columns: number[] }> = [];
      for (let y = from; y <= y0 + MAX_WRAP_LINES - 1; y++) {
        const l = y === y0 ? line : terminal.buffer.active.getLine(y);
        if (!l) break;
        cells.push(y === y0 ? { text, columns } : readLineCells(l, terminal.cols));
      }
      const here = y0 - from;
      const groups = findAbsolutePathSpans(cells.map((c) => c.text.trimEnd()))
        .map((g) => g.filter((s) => s.start[0] <= here && s.end[0] >= here))
        .filter((g) => g.length > 0);
      if (candidates.length === 0 && groups.length === 0) return callback(undefined);

      const probe = (p: string) => exists(p).catch(() => false);
      Promise.all([
        Promise.all(candidates.map((c) => probe(c.path))),
        Promise.all(groups.map((g) => Promise.all(g.map((s) => probe(s.path))))),
      ]).then(([rel, abs]) => {
        const links: ILink[] = candidates
          .filter((_, i) => rel[i])
          .map((c) => link(c.path, {
            start: { x: columns[c.start] + 1, y: bufferLineNumber },
            end: { x: columns[c.end - 1] + 1, y: bufferLineNumber },
          }));
        groups.forEach((g, gi) => {
          const s = g.find((_, i) => abs[gi][i]);
          if (!s) return;
          const at = ([li, idx]: [number, number]) => ({ x: cells[li].columns[idx] + 1, y: from + li + 1 });
          links.push(link(s.path, { start: at(s.start), end: at(s.end) }));
        });
        callback(links.length > 0 ? links : undefined);
      });
    },
  };
}
