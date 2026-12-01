import { describe, expect, it } from 'vitest';
import { notebookToMarkdown } from '../../src/renderer/utils/notebook';
import { highlightLines, languageForFile } from '../../src/renderer/utils/syntax-highlight';

describe('fork notebook + highlight', () => {
  it('converts cells and outputs', () => {
    const nb = JSON.stringify({ metadata: { kernelspec: { language: 'python' } }, cells: [
      { cell_type: 'markdown', source: ['# Título'] },
      { cell_type: 'code', execution_count: 3, source: 'print("```")', outputs: [
        { output_type: 'stream', text: ['hi\n'] },
        { output_type: 'display_data', data: { 'image/png': 'AAAA\n' } },
      ] },
    ] });
    const md = notebookToMarkdown(nb);
    expect(md).toContain('# Título');
    expect(md).toContain('In [3]');
    expect(md).toContain('````python\nprint("```")\n````');
    expect(md).toContain('![output](data:image/png;base64,AAAA)');
  });
  it('keeps a multi-line string coloured on every line', () => {
    expect(languageForFile('a.PY')).toBe('python');
    const lines = highlightLines('x = """a\nb"""\ny = 1', 'python');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('<span class="hljs-string">b&quot;&quot;&quot;</span>');
  });
});
