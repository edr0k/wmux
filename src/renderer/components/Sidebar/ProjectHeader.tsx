import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { useT } from '../../i18n';
import LoginSubmenu, { type LoginChoice } from './LoginSubmenu';
import { fitToViewport } from './fit-viewport';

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
  /** Fork: close every workspace of this project and forget the project. */
  onDelete: () => void;
  /** Fork: login profile of this project's terminals, if set. */
  login?: string;
  loginChoices: LoginChoice[];
  onCreateLogin: (name: string) => void;
  /** Folder new workspaces of this project open in, if set. */
  folder?: string;
  onPickFolder: () => void;
  onClearFolder: () => void;
  /** Pick a folder, then open a new workspace of this project there. */
  onCreateInFolder: () => void;
  /** Drop target highlight (a project or a workspace is being dragged onto this section). */
  dropActive: boolean;
  /** Drag-and-drop wiring; the Sidebar owns the drag state. */
  drag: {
    onStart: () => void;
    onOver: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent) => void;
    onEnd: () => void;
  };
}

export default function ProjectHeader({
  project, count, unread, collapsed, onToggle, onRename, onCreateHere, onUngroup, onDelete,
  login, loginChoices, onCreateLogin, folder, onPickFolder, onClearFolder, onCreateInFolder, dropActive, drag,
}: ProjectHeaderProps) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => fitToViewport(menuRef.current), [menu]);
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
      className={`sidebar__project-header${dropActive ? ' sidebar__project-header--drop' : ''}`}
      draggable={project !== null && editing === null}
      onDragStart={(e) => {
        if (project === null) return;
        e.dataTransfer.setData('text/plain', project);
        e.dataTransfer.effectAllowed = 'move';
        drag.onStart();
      }}
      onDragOver={drag.onOver}
      onDrop={drag.onDrop}
      onDragEnd={drag.onEnd}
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
      {login && <span className="sidebar__project-login" title={t('sidebar.loginHint')}>@{login}</span>}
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
          <LoginSubmenu choices={loginChoices} onCreate={onCreateLogin} onDone={() => setMenu(null)} />
          <div className="ctx-menu__separator" />
          {menuItem(t('sidebar.ungroupProject'), onUngroup)}
          {menuItem(t('sidebar.deleteProject'), () => {
            if (window.confirm(t('sidebar.deleteProjectConfirm').replace('{name}', label).replace('{n}', String(count)))) onDelete();
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}
