import React, { useCallback, useEffect, useState } from 'react';
import type { RoutineInfo, SurfaceId } from '../../../shared/types';
import { useStore } from '../../store';
import { useT } from '../../i18n';
import RoutineEditor, { type RoutineDraft } from './RoutineEditor';

const PROVIDER: Record<RoutineInfo['provider'], string> = { wmux: 'wmux', claude: 'Claude', codex: 'Codex' };

/**
 * Fork: routines in the sidebar. wmux's own routines are edited here (click),
 * run now (▶) and paused (⏸). Claude Desktop / Codex ones open their definition;
 * Codex can be paused/resumed in place, and both can be imported into wmux to
 * change times or where they run.
 */
export default function RoutinesSection() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [routines, setRoutines] = useState<RoutineInfo[]>([]);
  const [editing, setEditing] = useState<RoutineDraft | null>(null);

  const load = useCallback(() => {
    window.wmux?.system?.listRoutines?.()
      .then((r: RoutineInfo[]) => setRoutines(Array.isArray(r) ? r : []))
      .catch(() => setRoutines([]));
  }, []);
  // Loaded once so the header count is right; refreshed on every expand.
  useEffect(load, [load]);

  const openDetail = (r: RoutineInfo) => {
    const created = (window as any).__wmux_createSurface?.({ type: 'markdown' });
    const surfaceId = created?.surfaceId as SurfaceId | undefined;
    if (!surfaceId) return;
    useStore.getState().setMarkdownContent(surfaceId, r.detail, {
      fileName: r.filePath ? undefined : `${r.name}.md`,
      filePath: r.filePath,
    });
  };

  const act = (fn: () => Promise<unknown> | undefined) => (e: React.MouseEvent) => {
    e.stopPropagation();
    void Promise.resolve(fn()).finally(load);
  };

  return (
    <>
      <div
        className="sidebar__project-header"
        role="button"
        aria-expanded={open}
        onClick={() => { if (!open) load(); setOpen((v) => !v); }}
      >
        <span className="sidebar__project-chevron">{open ? '▾' : '▸'}</span>
        <span className="sidebar__project-name">{t('sidebar.routinesSection')}</span>
        <span className="sidebar__project-count">{routines.length}</span>
        <button
          className="sidebar__project-add"
          title="Nova rotina"
          onClick={(e) => { e.stopPropagation(); setEditing({}); }}
        >
          +
        </button>
      </div>
      {open && routines.map((r) => (
        <div
          key={`${r.provider}:${r.id}`}
          className={`sidebar__routine${r.paused ? ' sidebar__routine--paused' : ''}`}
          role="button"
          title={[r.description, r.schedule, r.paused ? t('sidebar.routinePaused') : ''].filter(Boolean).join('\n')}
          onClick={() => (r.routine ? setEditing(r.routine) : openDetail(r))}
        >
          <span className="sidebar__routine-name">{r.name}</span>
          <span className="sidebar__routine-meta">
            {PROVIDER[r.provider]}{r.schedule ? ` · ${r.schedule}` : ''}{r.paused ? ` · ${t('sidebar.routinePaused')}` : ''}
          </span>
          <span className="sidebar__routine-actions">
            {r.routine && (
              <>
                <button title="Rodar agora" onClick={act(() => window.wmux?.system?.runRoutineNow?.(r.id))}>▶</button>
                <button
                  title={r.paused ? 'Ativar' : 'Pausar'}
                  onClick={act(() => window.wmux?.system?.saveRoutine?.({ ...r.routine, enabled: !!r.paused }))}
                >
                  {r.paused ? '⏵' : '⏸'}
                </button>
              </>
            )}
            {r.provider === 'codex' && (
              <button
                title={r.paused ? 'Ativar no Codex' : 'Pausar no Codex'}
                onClick={act(() => window.wmux?.system?.setCodexRoutinePaused?.(r.id, !r.paused))}
              >
                {r.paused ? '⏵' : '⏸'}
              </button>
            )}
            {r.importable && (
              <button
                title="Importar para o wmux (para mudar horário e onde roda; pause a original no app dela)"
                onClick={(e) => { e.stopPropagation(); setEditing({ ...r.importable, enabled: false, target: 'new' }); }}
              >
                ⇩
              </button>
            )}
          </span>
        </div>
      ))}
      {editing && <RoutineEditor initial={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </>
  );
}
