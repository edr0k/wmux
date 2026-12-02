import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import type { WmuxRoutine } from '../../../shared/types';
import { useStore } from '../../store';

const DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const DAY_TITLES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export type RoutineDraft = Partial<WmuxRoutine>;

/** Fork: create/edit a wmux routine. Saving goes to main (routines.json). */
export default function RoutineEditor({ initial, onClose, onSaved }: {
  initial: RoutineDraft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const projects = useStore((s) => s.sidebarPrefs.projects) ?? [];
  const workspaceTitles = useStore((s) => s.workspaces.filter((w) => !w.archived).map((w) => w.title));
  const [r, setR] = useState<RoutineDraft>({
    agent: 'claude', enabled: true, times: [], days: [], target: 'new', ...initial,
  });
  const [timesText, setTimesText] = useState((initial.times ?? []).join(', '));
  const set = (patch: RoutineDraft) => setR((cur) => ({ ...cur, ...patch }));

  const times = timesText.split(/[,\s]+/).filter(Boolean);
  const badTime = times.find((t) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(t));
  const canSave = !!r.name?.trim() && !!r.prompt?.trim() && times.length > 0 && !badTime
    && (r.target !== 'workspace' || !!r.workspaceTitle);

  const save = async () => {
    await window.wmux?.system?.saveRoutine?.({ ...r, times: times.map((t) => t.padStart(5, '0')) });
    onSaved();
    onClose();
  };
  const remove = async () => {
    if (!r.id || !window.confirm(`Excluir a rotina "${r.name}"?`)) return;
    await window.wmux?.system?.deleteRoutine?.(r.id);
    onSaved();
    onClose();
  };

  return ReactDOM.createPortal(
    <div className="confirm-dialog__overlay" onClick={onClose}>
      <div className="confirm-dialog routine-editor" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="confirm-dialog__title">{r.id ? 'Editar rotina' : 'Nova rotina'}</div>

        <label className="confirm-dialog__message">Nome</label>
        <input autoFocus className="worktree-modal__input" value={r.name ?? ''} maxLength={120}
          onChange={(e) => set({ name: e.target.value })} />

        <label className="confirm-dialog__message">Prompt</label>
        <textarea className="worktree-modal__input routine-editor__prompt" value={r.prompt ?? ''} rows={6}
          onChange={(e) => set({ prompt: e.target.value })} />

        <div className="routine-editor__row">
          <label className="confirm-dialog__message">Agente</label>
          <select className="worktree-modal__input" value={r.agent} onChange={(e) => set({ agent: e.target.value as WmuxRoutine['agent'] })}>
            <option value="claude">Claude</option>
            <option value="codex">Codex</option>
          </select>
        </div>

        <label className="confirm-dialog__message">Horários (ex.: 09:00, 13:30)</label>
        <input className="worktree-modal__input" value={timesText} onChange={(e) => setTimesText(e.target.value)} />
        {badTime && <div className="worktree-modal__error">Horário inválido: {badTime}</div>}

        <label className="confirm-dialog__message">Dias (nenhum marcado = todos)</label>
        <div className="routine-editor__days">
          {DAYS.map((d, i) => (
            <button key={i} type="button" title={DAY_TITLES[i]}
              className={`routine-editor__day${r.days?.includes(i) ? ' routine-editor__day--on' : ''}`}
              onClick={() => set({ days: r.days?.includes(i) ? r.days.filter((x) => x !== i) : [...(r.days ?? []), i] })}>
              {d}
            </button>
          ))}
        </div>

        <label className="confirm-dialog__message">Onde rodar</label>
        <select className="worktree-modal__input" value={r.target} onChange={(e) => set({ target: e.target.value as WmuxRoutine['target'] })}>
          <option value="new">Novo workspace a cada execução</option>
          <option value="workspace">Novo painel num workspace existente</option>
        </select>
        {r.target === 'new' ? (
          <>
            <label className="confirm-dialog__message">Projeto (a pasta do projeto vira a pasta do terminal)</label>
            <select className="worktree-modal__input" value={r.project ?? ''} onChange={(e) => set({ project: e.target.value || undefined })}>
              <option value="">Sem projeto</option>
              {projects.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <label className="confirm-dialog__message">Pasta (opcional, vence a do projeto)</label>
            <input className="worktree-modal__input" value={r.cwd ?? ''} placeholder="C:\…" onChange={(e) => set({ cwd: e.target.value || undefined })} />
          </>
        ) : (
          <>
            <label className="confirm-dialog__message">Workspace</label>
            <select className="worktree-modal__input" value={r.workspaceTitle ?? ''} onChange={(e) => set({ workspaceTitle: e.target.value || undefined })}>
              <option value="">Escolha…</option>
              {[...new Set(workspaceTitles)].map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </>
        )}

        <label className="routine-editor__check">
          <input type="checkbox" checked={r.enabled !== false} onChange={(e) => set({ enabled: e.target.checked })} /> Ativa
        </label>

        <div className="confirm-dialog__actions">
          {r.id && <button type="button" className="confirm-dialog__btn" onClick={remove}>Excluir</button>}
          <button type="button" className="confirm-dialog__btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="confirm-dialog__btn confirm-dialog__btn--primary" disabled={!canSave} onClick={save}>Salvar</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
