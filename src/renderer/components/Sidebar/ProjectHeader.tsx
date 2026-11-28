import React, { useState } from 'react';
import { useT } from '../../i18n';

interface ProjectHeaderProps {
  /** null = the "No project" section. */
  project: string | null;
  count: number;
  /** Summed unread count, shown while collapsed so a waiting agent is not hidden. */
  unread: number;
  collapsed: boolean;
  onToggle: () => void;
  onRename: (name: string) => void;
}

export default function ProjectHeader({ project, count, unread, collapsed, onToggle, onRename }: ProjectHeaderProps) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const label = project ?? t('sidebar.ungrouped');

  const submit = () => {
    const name = editing?.trim();
    if (name && name !== project) onRename(name);
    setEditing(null);
  };

  return (
    <div
      className="sidebar__project-header"
      role="button"
      aria-expanded={!collapsed}
      onClick={() => { if (editing === null) onToggle(); }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (project !== null) setEditing(project);
      }}
      title={project !== null ? t('sidebar.renameProject') : undefined}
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
    </div>
  );
}
