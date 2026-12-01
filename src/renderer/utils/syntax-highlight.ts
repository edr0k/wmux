// Fork: syntax highlighting for the code pane and notebook cells.
// highlight.js core plus a handful of languages, not the full bundle (~1 MB).
import hljs from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import bash from 'highlight.js/lib/languages/bash';
import powershell from 'highlight.js/lib/languages/powershell';
import yaml from 'highlight.js/lib/languages/yaml';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import r from 'highlight.js/lib/languages/r';
import ini from 'highlight.js/lib/languages/ini';

const LANGS = { python, javascript, typescript, json, sql, bash, powershell, yaml, css, xml, r, ini };
for (const [name, def] of Object.entries(LANGS)) hljs.registerLanguage(name, def);

const BY_EXT: Record<string, string> = {
  py: 'python', pyw: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', json: 'json', jsonc: 'json', sql: 'sql',
  sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', psm1: 'powershell', yml: 'yaml', yaml: 'yaml',
  css: 'css', html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', r: 'r', ini: 'ini', toml: 'ini', cfg: 'ini',
};

/** highlight.js language for a file name, or null when it is not one we register. */
export function languageForFile(fileName: string | undefined): string | null {
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
  return BY_EXT[ext] ?? null;
}

export function isKnownLanguage(lang: string): boolean {
  return !!hljs.getLanguage(lang);
}

/** Whole-block highlight as escaped HTML (hljs escapes the source). */
export function highlightBlock(code: string, lang: string): string {
  return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
}

/**
 * Highlight the whole file at once (so multi-line strings and comments keep
 * their colour), then split the HTML per line, closing the spans still open at
 * each line end and reopening them on the next line.
 */
export function highlightLines(code: string, lang: string): string[] {
  const html = highlightBlock(code, lang);
  const out: string[] = [];
  const open: string[] = [];
  for (const raw of html.split('\n')) {
    let line = open.join('') + raw;
    const re = /<span[^>]*>|<\/span>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw))) {
      if (m[0] === '</span>') open.pop();
      else open.push(m[0]);
    }
    line += '</span>'.repeat(open.length);
    out.push(line);
  }
  return out;
}
