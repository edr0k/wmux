import React, { useCallback, useEffect, useState } from 'react';
import type { RoutineInfo, SurfaceId } from '../../../shared/types';
import { useStore } from '../../store';
import { useT } from '../../i18n';

const PROVIDER: Record<RoutineInfo['provider'], string> = { claude: 'Claude', codex: 'Codex' };

/** Fork: this PC's scheduled routines (Claude Desktop + Codex), read-only. Click opens the definition. */
export default function RoutinesSection() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [routines, setRoutines] = useState<RoutineInfo[] | null>(null);

  const load = useCallback(() => {
    window.wmux?.system?.listRoutines?.()
      .then((r: RoutineInfo[]) => setRoutines(Array.isArray(r) ? r : []))
      .catch(() => setRoutines([]));
  }, []);
  // Loaded once so the header count is right; refreshed on every expand.
  useEffect(load, [load]);

  const openRoutine = (r: RoutineInfo) => {
    const created = (window as any).__wmux_createSurface?.({ type: 'markdown' });
    const surfaceId = created?.surfaceId as SurfaceId | undefined;
    if (!surfaceId) return;
    useStore.getState().setMarkdownContent(surfaceId, r.detail, {
      fileName: r.filePath ? undefined : `${r.name}.md`,
      filePath: r.filePath,
    });
  };

  if (!routines || routines.length === 0) return null;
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
      </div>
      {open && routines.map((r) => (
        <div
          key={`${r.provider}:${r.id}`}
          className={`sidebar__routine${r.paused ? ' sidebar__routine--paused' : ''}`}
          role="button"
          title={[r.description, r.schedule, r.paused ? t('sidebar.routinePaused') : ''].filter(Boolean).join('\n')}
          onClick={() => openRoutine(r)}
        >
          <span className="sidebar__routine-name">{r.name}</span>
          <span className="sidebar__routine-meta">
            {PROVIDER[r.provider]}{r.schedule ? ` · ${r.schedule}` : ''}{r.paused ? ` · ${t('sidebar.routinePaused')}` : ''}
          </span>
        </div>
      ))}
    </>
  );
}
