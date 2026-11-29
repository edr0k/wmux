import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { useT } from '../../i18n';

const PROJECT_DRAG_TYPE = 'application/x-wmux-project';

interface ProjectHeaderProps {
  /** null = the "No project" section. */
  project: string | null;
  count: number;
  /** Summed unread count, shown while collapsed so a waiting agent is not hidden. */
  unread: number;
  collapsed: boolean;
  onToggle: () => void;
  onRename: (name: string) => void;
  /** New workspace inside this project. */
  onCreateHere: () => void;
  /** Take every workspace out of this project. */
  onUngroup: () => void;
  /** Folder new workspaces of this project open in, if set. */
  folder?: string;
  onPickFolder: () => void;
  onClearFolder: () => void;
  /** Pick a folder, then open a new workspace of this project there. */
  onCreateInFolder: () => void;
  /** Another project header was dropped on this one. */
  onProjectDrop: (from: string) => void;
}

export default function ProjectHeader({
  project, count, unread, collapsed, onToggle, onRename, onCreateHere, onUngroup,
  folder, onPickFolder, onClearFolder, onCreateInFolder, onProjectDrop,
}: ProjectHeaderProps) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const label = project ?? t('sidebar.ungrouped');

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu]);

  const submit = () => {
    const name = editing?.trim();
    if (name && name !== project) onRename(name);
    setEditing(null);
  };

  const menuItem = (text: string, action: () => void) => (
    <div className="ctx-menu__item" role="menuitem" onClick={() => { action(); setMenu(null); }}>{text}</div>
  );

  return (
    <div
      className={`sidebar__project-header${dropOver ? ' sidebar__project-header--drop' : ''}`}
      draggable={project !== null && editing === null}
      onDragStart={(e) => {
        if (project === null) return;
        e.dataTransfer.setData(PROJECT_DRAG_TYPE, project);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (project === null || !e.dataTransfer.types.includes(PROJECT_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDropOver(true);
      }}
      onDragLeave={() => setDropOver(false)}
      onDrop={(e) => {
        const from = e.dataTransfer.getData(PROJECT_DRAG_TYPE);
        setDropOver(false);
        if (!from || project === null) return;
        e.preventDefault();
        if (from !== project) onProjectDrop(from);
      }}
      role="button"
      aria-expanded={!collapsed}
      onClick={() => { if (editing === null) onToggle(); }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (project !== null) setEditing(project);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (project !== null) setMenu({ x: e.clientX, y: e.clientY });
      }}
      title={project !== null ? [folder, t('sidebar.renameProject'), t('sidebar.dragProject')].filter(Boolean).join('\n') : undefined}
    >
      <span className="sidebar__project-chevron">{collapsed ? '▸' : '▾'}</span>
      {editing !== null ? (
        <input
          autoFocus
          className="ctx-menu__rename-input"
          value={editing}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setEditing(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
            if (e.key === 'Escape') setEditing(null);
          }}
          onBlur={submit}
        />
      ) : (
        <span className="sidebar__project-name">{label}</span>
      )}
      <span className="sidebar__project-count">{count}</span>
      {collapsed && unread > 0 && <span className="sidebar__project-unread">{unread}</span>}
      {project !== null && (
        <button
          className="sidebar__project-add"
          title={t('sidebar.newWorkspaceInProject')}
          onClick={(e) => { e.stopPropagation(); onCreateHere(); }}
        >
          +
        </button>
      )}
      {menu && ReactDOM.createPortal(
        <div
          ref={menuRef}
          className="ctx-menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 228), top: Math.min(menu.y, window.innerHeight - 200) }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          {menuItem(t('sidebar.newWorkspaceInProject'), onCreateHere)}
          {menuItem(t('sidebar.newWorkspaceInFolder'), onCreateInFolder)}
          <div className="ctx-menu__separator" />
          {menuItem(t('sidebar.setProjectFolder'), onPickFolder)}
          {folder && menuItem(t('sidebar.clearProjectFolder'), onClearFolder)}
          {menuItem(t('sidebar.renameProjectAction'), () => setEditing(project))}
          <div className="ctx-menu__separator" />
          {menuItem(t('sidebar.ungroupProject'), onUngroup)}
        </div>,
        document.body,
      )}
    </div>
  );
}
