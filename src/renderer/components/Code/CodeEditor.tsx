// Fork: CodeMirror 6 editor for the code pane and notebook cells.
// Uncontrolled after mount: the doc is seeded once, edits flow out via onChange,
// and a new `value` from outside replaces the doc only when it differs (reload).

import React, { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { markdown } from '@codemirror/lang-markdown';
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark';

export type EditorLang = 'python' | 'markdown' | null;

export function editorLangForFile(name: string | undefined): EditorLang {
  if (/\.(py|pyw|pyi)$/i.test(name ?? '')) return 'python';
  if (/\.(md|markdown)$/i.test(name ?? '')) return 'markdown';
  return null;
}

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'inherit', fontSize: 'inherit' },
  '.cm-scroller': { fontFamily: 'var(--font-mono, Consolas, monospace)' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--ui-text-muted)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'rgba(var(--ui-overlay-rgb), 0.04)' },
  '.cm-cursor': { borderLeftColor: 'var(--ui-text-primary)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgba(99,132,255,0.35)' },
});

export interface CodeEditorProps {
  value: string;
  onChange: (text: string) => void;
  lang: EditorLang;
  /** Extra keys, ahead of the defaults (Ctrl+S, Shift+Enter…). Return true when handled. */
  keys?: Record<string, () => boolean>;
  autoFocus?: boolean;
  /** Grow with content (notebook cells) instead of filling the parent. */
  autoHeight?: boolean;
  className?: string;
}

export function CodeEditor({ value, onChange, lang, keys, autoFocus, autoHeight, className }: CodeEditorProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Latest callbacks without rebuilding the editor on every render.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const keysRef = useRef(keys);
  keysRef.current = keys;

  useEffect(() => {
    const extra: Extension[] = [];
    if (lang === 'python') extra.push(python());
    if (lang === 'markdown') extra.push(markdown());
    const bound = Object.keys(keysRef.current ?? {}).map((key) => ({
      key,
      preventDefault: true,
      run: () => keysRef.current?.[key]?.() ?? false,
    }));
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(keymap.of(bound)),
          basicSetup,
          keymap.of([indentWithTab]),
          syntaxHighlighting(oneDarkHighlightStyle),
          theme,
          autoHeight ? EditorView.theme({ '&': { height: 'auto' } }) : [],
          ...extra,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    if (autoFocus) v.focus();
    return () => { v.destroy(); view.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, autoHeight]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div ref={host} className={className} />;
}
