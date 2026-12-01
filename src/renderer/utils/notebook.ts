// Fork: Jupyter notebook (.ipynb) → markdown for the read-only notebook view.
// Markdown cells pass through; code cells become fenced blocks (highlighted by
// the markdown renderer); outputs become text blocks, markdown, or data-URI images.

type Source = string | string[] | undefined;
const text = (s: Source): string => (Array.isArray(s) ? s.join('') : s ?? '');
// Tracebacks carry terminal colour codes.
const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

/** A fence longer than any backtick run inside, so cell content cannot close it. */
function fence(body: string, lang = ''): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((m) => m.length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${body.replace(/\n$/, '')}\n${f}`;
}

function renderOutput(out: any): string {
  switch (out?.output_type) {
    case 'stream':
      return fence(stripAnsi(text(out.text)), 'text');
    case 'error':
      return fence(stripAnsi([`${out.ename}: ${out.evalue}`, ...(out.traceback ?? [])].join('\n')), 'text');
    case 'execute_result':
    case 'display_data': {
      const data = out.data ?? {};
      for (const mime of ['image/png', 'image/jpeg', 'image/gif']) {
        if (data[mime]) return `![output](data:${mime};base64,${text(data[mime]).replace(/\s/g, '')})`;
      }
      if (data['image/svg+xml']) {
        return `![output](data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text(data['image/svg+xml']))))})`;
      }
      if (data['text/markdown']) return text(data['text/markdown']);
      if (data['text/plain']) return fence(stripAnsi(text(data['text/plain'])), 'text');
      return '';
    }
    default:
      return '';
  }
}

export function notebookToMarkdown(raw: string): string {
  let nb: any;
  try { nb = JSON.parse(raw); } catch { return fence(raw, 'json'); }
  const lang = String(nb?.metadata?.kernelspec?.language ?? nb?.metadata?.language_info?.name ?? 'python').toLowerCase();
  const parts: string[] = [];
  for (const cell of Array.isArray(nb?.cells) ? nb.cells : []) {
    const src = text(cell.source);
    if (cell.cell_type === 'markdown') {
      parts.push(src);
    } else if (cell.cell_type === 'code') {
      const n = cell.execution_count != null ? `In [${cell.execution_count}]` : 'In [ ]';
      parts.push(`<sub>${n}</sub>\n\n${fence(src, lang)}`);
      const outs = (cell.outputs ?? []).map(renderOutput).filter(Boolean);
      if (outs.length) parts.push(outs.join('\n\n'));
    } else {
      parts.push(fence(src));
    }
  }
  return parts.join('\n\n');
}
