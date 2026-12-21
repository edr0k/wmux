// Fork: editable, runnable Jupyter notebook inside the code pane. The kernel
// lives in main (main/notebook-kernel.ts); this view owns the cells and saves
// through the code pane's own save path (grant + mtime guard).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { CodeEditor } from '../Code/CodeEditor';
import { renderMarkdownDocument } from '../Markdown/markdown-document';
import {
  blankNotebook, emptyCell, parseNotebook, serializeNotebook, stripAnsi, wantsCellIds,
  type CellType, type NbCell, type Notebook,
} from './notebook-model';
import type { SurfaceId } from '../../../shared/types';
import '../../styles/notebook.css';

type KernelState = 'off' | 'starting' | 'idle' | 'busy' | 'error';

export interface NotebookViewProps {
  surfaceId: SurfaceId;
  rootSurfaceId: SurfaceId | null;
  relPath: string | null;
  filePath: string;
  content: string;
  saving: boolean;
  saveError: string | null;
  onDirty: (dirty: boolean) => void;
  onSave: (text: string) => Promise<boolean>;
  onReload: () => void;
}

export function NotebookView(props: NotebookViewProps): React.JSX.Element {
  const { surfaceId, rootSurfaceId, relPath, filePath, content, saving, saveError, onDirty, onSave, onReload } = props;
  const t = useT();
  const [nb, setNb] = useState<Notebook | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [editingMd, setEditingMd] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [kernel, setKernel] = useState<KernelState>('off');
  const [kernelMsg, setKernelMsg] = useState<string | null>(null);
  // What we last saved: the store echoes it back as `content`, and re-parsing
  // our own save would drop editing state and cell keys.
  const savedRef = useRef<string | null>(null);
  const nbRef = useRef<Notebook | null>(null);
  nbRef.current = nb;
  const readyRef = useRef<{ promise: Promise<boolean>; resolve: (ok: boolean) => void } | null>(null);

  useEffect(() => {
    if (content === savedRef.current) return;
    try {
      const parsed = content.trim() ? parseNotebook(content) : blankNotebook();
      setNb(parsed);
      setParseError(null);
      setDirty(false);
      setSelected(parsed.cells[0]?.key ?? null);
      setEditingMd(new Set());
    } catch (e) {
      setParseError(String((e as Error).message ?? e));
    }
  }, [content]);

  // The parent passes a fresh callback each render; only `dirty` should re-fire this.
  const onDirtyRef = useRef(onDirty);
  onDirtyRef.current = onDirty;
  useEffect(() => { onDirtyRef.current(dirty); }, [dirty]);

  const update = useCallback((fn: (cells: NbCell[]) => NbCell[]) => {
    setNb((cur) => (cur ? { ...cur, cells: fn(cur.cells) } : cur));
  }, []);
  const edit = useCallback((fn: (cells: NbCell[]) => NbCell[]) => { update(fn); setDirty(true); }, [update]);
  const patchCell = useCallback((key: string, patch: Partial<NbCell> | ((c: NbCell) => Partial<NbCell>)) => {
    update((cells) => cells.map((c) => (c.key === key ? { ...c, ...(typeof patch === 'function' ? patch(c) : patch) } : c)));
  }, [update]);

  // ─── Kernel ────────────────────────────────────────────────────────────────
  useEffect(() => window.wmux.notebook.onEvent((id: string, e: any) => {
    if (id !== surfaceId) return;
    if (e.ready) {
      setKernel('idle'); setKernelMsg(null);
      readyRef.current?.resolve(true);
      return;
    }
    if (e.fatal || e.exited) {
      const msg = e.fatal === 'missing'
        ? t('notebook.missing', 'Python is missing jupyter_client/ipykernel. Run: python -m pip install ipykernel jupyter_client')
        : e.fatal === 'spawn'
          ? t('notebook.noPython', 'Could not start python — is it on PATH?')
          : (e.detail || (e.fatal ? t('notebook.startFailed', 'The kernel failed to start') : null));
      setKernel(e.fatal ? 'error' : 'off');
      setKernelMsg(msg ? String(msg) : null);
      setRunning(new Set());
      readyRef.current?.resolve(false);
      readyRef.current = null;
      return;
    }
    if (!e.id) return;
    if (e.clear) patchCell(e.id, { outputs: [] });
    if (e.output) patchCell(e.id, (c) => ({ outputs: [...c.outputs, e.output] }));
    if (e.done) {
      patchCell(e.id, { count: typeof e.count === 'number' ? e.count : null });
      setRunning((r) => { const n = new Set(r); n.delete(e.id); if (!n.size) setKernel('idle'); return n; });
      setDirty(true);
    }
  }), [surfaceId, patchCell, t]);

  // The kernel dies with the pane.
  useEffect(() => () => { void window.wmux.notebook.stop(surfaceId); }, [surfaceId]);

  const ensureKernel = useCallback(async (): Promise<boolean> => {
    if (readyRef.current) return readyRef.current.promise;
    if (!rootSurfaceId || !relPath) return false;
    let resolve!: (ok: boolean) => void;
    const promise = new Promise<boolean>((r) => { resolve = r; });
    readyRef.current = { promise, resolve };
    setKernel('starting'); setKernelMsg(null);
    const res = await window.wmux.notebook.start(surfaceId, rootSurfaceId, relPath);
    if (!res || 'error' in res) {
      setKernel('error');
      setKernelMsg(res?.code === 'remote'
        ? t('notebook.remote', 'Notebooks run only on local panes')
        : String(res?.error ?? 'failed'));
      readyRef.current = null;
      resolve(false);
    }
    return promise;
  }, [surfaceId, rootSurfaceId, relPath, t]);

  const runCells = useCallback(async (keys: string[]) => {
    const cells = (nbRef.current?.cells ?? []).filter((c) => keys.includes(c.key) && c.type === 'code');
    if (!cells.length) return;
    if (!(await ensureKernel())) return;
    for (const c of cells) {
      patchCell(c.key, { outputs: [], count: null });
      setRunning((r) => new Set(r).add(c.key));
      setKernel('busy');
      void window.wmux.notebook.exec(surfaceId, c.key, c.source);
    }
  }, [ensureKernel, patchCell, surfaceId]);

  const restart = useCallback(async () => {
    if (!readyRef.current) return;
    let resolve!: (ok: boolean) => void;
    const promise = new Promise<boolean>((r) => { resolve = r; });
    readyRef.current = { promise, resolve };
    setKernel('starting');
    await window.wmux.notebook.interrupt(surfaceId);
    await window.wmux.notebook.restart(surfaceId);
    setRunning(new Set());
  }, [surfaceId]);

  // ─── Editing ───────────────────────────────────────────────────────────────
  const save = useCallback(async () => {
    if (!nbRef.current) return;
    const text = serializeNotebook(nbRef.current);
    const prev = savedRef.current;
    savedRef.current = text;
    if (await onSave(text)) setDirty(false);
    else savedRef.current = prev;
  }, [onSave]);

  const addCell = (type: CellType, after: string | null) => {
    if (!nb) return;
    const cell = emptyCell(type, wantsCellIds(nb));
    edit((cells) => {
      const i = after ? cells.findIndex((c) => c.key === after) : cells.length - 1;
      return [...cells.slice(0, i + 1), cell, ...cells.slice(i + 1)];
    });
    setSelected(cell.key);
    if (type === 'markdown') setEditingMd((s) => new Set(s).add(cell.key));
  };
  const move = (key: string, dir: -1 | 1) => edit((cells) => {
    const i = cells.findIndex((c) => c.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= cells.length) return cells;
    const next = [...cells];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const remove = (key: string) => edit((cells) => cells.filter((c) => c.key !== key));

  const runAndNext = (key: string) => {
    const cells = nbRef.current?.cells ?? [];
    const i = cells.findIndex((c) => c.key === key);
    const cell = cells[i];
    if (cell?.type === 'markdown') setEditingMd((s) => { const n = new Set(s); n.delete(key); return n; });
    else void runCells([key]);
    if (i === cells.length - 1) addCell('code', key);
    else setSelected(cells[i + 1]?.key ?? key);
  };

  if (parseError) {
    return (
      <div className="code-pane">
        <div className="code-pane__status code-pane__status--error">
          {t('notebook.parseError', 'Not a valid notebook')}: {parseError}
        </div>
      </div>
    );
  }
  if (!nb) return <div className="code-pane" />;

  const kernelLabel: Record<KernelState, string> = {
    off: t('notebook.kernelOff', 'Kernel: off'),
    starting: t('notebook.kernelStarting', 'Kernel: starting…'),
    idle: t('notebook.kernelIdle', 'Kernel: idle'),
    busy: t('notebook.kernelBusy', 'Kernel: busy'),
    error: t('notebook.kernelError', 'Kernel: error'),
  };

  return (
    <div className="code-pane notebook">
      <div className="code-pane__toolbar" title={filePath}>
        <span className="code-pane__path">{filePath}</span>
        {dirty && <span className="code-pane__dirty">{t('code.unsaved', 'Unsaved changes')}</span>}
        <button className="code-pane__action code-pane__action--primary" onClick={() => void runCells(nb.cells.map((c) => c.key))}>
          ▶▶ {t('notebook.runAll', 'Run all')}
        </button>
        <button className="code-pane__action" disabled={kernel !== 'busy'} onClick={() => void window.wmux.notebook.interrupt(surfaceId)}>
          ■ {t('notebook.interrupt', 'Interrupt')}
        </button>
        <button className="code-pane__action" disabled={kernel === 'off' || kernel === 'error'} onClick={() => void restart()}>
          ↻ {t('notebook.restart', 'Restart')}
        </button>
        <button className="code-pane__action" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? '…' : t('code.save', 'Save (Ctrl+S)')}
        </button>
        <span className={`notebook__kernel notebook__kernel--${kernel}`}>{kernelLabel[kernel]}</span>
      </div>
      {(kernelMsg || saveError) && (
        <div className="code-pane__status code-pane__status--error">
          <span>{saveError ?? kernelMsg}</span>
          {saveError && (
            <button className="code-pane__action" onClick={onReload}>{t('code.reload', 'Reload from disk')}</button>
          )}
        </div>
      )}
      <div className="code-pane__body notebook__body">
        {nb.cells.map((cell) => {
          const isSel = selected === cell.key;
          const keys = {
            'Shift-Enter': () => { runAndNext(cell.key); return true; },
            'Mod-Enter': () => {
              if (cell.type === 'markdown') setEditingMd((s) => { const n = new Set(s); n.delete(cell.key); return n; });
              else void runCells([cell.key]);
              return true;
            },
            'Mod-s': () => { void save(); return true; },
          };
          const setSource = (source: string) => edit((cells) => cells.map((c) => (c.key === cell.key ? { ...c, source } : c)));
          return (
            <div key={cell.key} className={`notebook__cell${isSel ? ' notebook__cell--selected' : ''}`} onMouseDown={() => setSelected(cell.key)}>
              <div className="notebook__gutter">
                {cell.type === 'code' && (
                  <>
                    <button className="notebook__run" title={t('notebook.runCell', 'Run cell (Shift+Enter)')} onClick={() => void runCells([cell.key])}>
                      {running.has(cell.key) ? '◌' : '▶'}
                    </button>
                    <span className="notebook__count">[{running.has(cell.key) ? '*' : cell.count ?? ' '}]</span>
                  </>
                )}
              </div>
              <div className="notebook__main">
                {cell.type === 'markdown' && !editingMd.has(cell.key) ? (
                  <div
                    className="markdown-pane__content notebook__md"
                    title={t('notebook.editMd', 'Double-click to edit')}
                    onDoubleClick={() => setEditingMd((s) => new Set(s).add(cell.key))}
                    dangerouslySetInnerHTML={{ __html: renderMarkdownDocument(cell.source || '*…*') }}
                  />
                ) : (
                  <CodeEditor
                    className="notebook__editor"
                    value={cell.source}
                    onChange={setSource}
                    lang={cell.type === 'code' ? 'python' : cell.type === 'markdown' ? 'markdown' : null}
                    autoHeight
                    autoFocus={isSel && cell.source === ''}
                    keys={keys}
                  />
                )}
                {cell.type === 'code' && cell.outputs.length > 0 && (
                  <div className="notebook__outputs">
                    {cell.outputs.map((o, i) => <Output key={i} out={o} />)}
                  </div>
                )}
              </div>
              {isSel && (
                <div className="notebook__cell-tools">
                  <button title={t('notebook.up', 'Move up')} onClick={() => move(cell.key, -1)}>↑</button>
                  <button title={t('notebook.down', 'Move down')} onClick={() => move(cell.key, 1)}>↓</button>
                  {cell.type === 'code' && cell.outputs.length > 0 && (
                    <button title={t('notebook.clearOut', 'Clear output')} onClick={() => { patchCell(cell.key, { outputs: [] }); setDirty(true); }}>⌫</button>
                  )}
                  <button title={t('notebook.delete', 'Delete cell')} onClick={() => remove(cell.key)}>🗑</button>
                </div>
              )}
            </div>
          );
        })}
        <div className="notebook__add">
          <button className="code-pane__action" onClick={() => addCell('code', selected)}>+ {t('notebook.addCode', 'Code')}</button>
          <button className="code-pane__action" onClick={() => addCell('markdown', selected)}>+ {t('notebook.addMd', 'Markdown')}</button>
        </div>
      </div>
    </div>
  );
}

const text = (s: unknown): string => (Array.isArray(s) ? s.join('') : typeof s === 'string' ? s : '');

function Output({ out }: { out: any }): React.JSX.Element | null {
  switch (out?.output_type) {
    case 'stream':
      return <pre className={`notebook__out notebook__out--${out.name === 'stderr' ? 'stderr' : 'stdout'}`}>{stripAnsi(text(out.text))}</pre>;
    case 'error':
      return (
        <pre className="notebook__out notebook__out--error">
          {stripAnsi([`${out.ename}: ${out.evalue}`, ...(out.traceback ?? [])].join('\n'))}
        </pre>
      );
    case 'execute_result':
    case 'display_data': {
      const data = out.data ?? {};
      for (const mime of ['image/png', 'image/jpeg', 'image/gif']) {
        if (data[mime]) return <img className="notebook__img" alt="" src={`data:${mime};base64,${text(data[mime]).replace(/\s/g, '')}`} />;
      }
      if (data['image/svg+xml']) {
        return <img className="notebook__img" alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text(data['image/svg+xml']))}`} />;
      }
      if (data['text/html']) return <HtmlOutput html={text(data['text/html'])} />;
      if (data['text/markdown']) {
        return <div className="markdown-pane__content" dangerouslySetInnerHTML={{ __html: renderMarkdownDocument(text(data['text/markdown'])) }} />;
      }
      if (data['text/plain']) return <pre className="notebook__out">{stripAnsi(text(data['text/plain']))}</pre>;
      return null;
    }
    default:
      return null;
  }
}

/**
 * Kernel HTML (pandas tables…) in a sandboxed iframe: no `allow-scripts`, so
 * nothing in it runs; `allow-same-origin` only so we can measure its height.
 */
function HtmlOutput({ html }: { html: string }): React.JSX.Element {
  const ref = useRef<HTMLIFrameElement>(null);
  const doc = useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const fg = css.getPropertyValue('--ui-text-primary').trim() || '#e8edf5';
    const border = css.getPropertyValue('--ui-border').trim() || '#343e4e';
    return `<!doctype html><meta charset="utf-8"><style>
      html,body{margin:0;background:transparent;color:${fg};font:12px/1.4 'Segoe UI',sans-serif}
      table{border-collapse:collapse}th,td{border:1px solid ${border};padding:2px 8px;text-align:right}
      th{font-weight:600}</style>${html}`;
  }, [html]);
  const fit = () => {
    const d = ref.current?.contentDocument;
    if (d && ref.current) ref.current.style.height = `${d.documentElement.scrollHeight + 4}px`;
  };
  return <iframe ref={ref} className="notebook__html" sandbox="allow-same-origin" srcDoc={doc} onLoad={fit} />;
}

export default NotebookView;
