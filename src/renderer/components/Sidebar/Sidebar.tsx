import React, { useState, useCallback, useEffect } from 'react';
import SplitDivider from '../SplitPane/SplitDivider';
import { WorkspaceInfo, WorkspaceId, PaneId } from '../../../shared/types';
import WorkspaceRow from './WorkspaceRow';
import SidebarResizeHandle from './SidebarResizeHandle';
import WorkspaceContextMenu from './WorkspaceContextMenu';
import SessionMenu from './SessionMenu';
import NewWorkspaceButton from './NewWorkspaceButton';
import type { LoginChoice } from './LoginSubmenu';
import NewWorktreeModal from './NewWorktreeModal';
import OrchestrationPanel from './OrchestrationPanel';
import AgentRosterBanner from './AgentRosterBanner';
import RoutinesSection from './RoutinesSection';
import ProjectHeader from './ProjectHeader';
import { groupWorkspacesByProject, moveProject, projectNames, projectOf } from './project-groups';
import type { AgentRosterEntry } from '../../store/agent-rollup';
import { DropEdge, edgeForListPointer, edgeForPointer, reorderByDrop } from './reorder';
import { keepPaneFocus } from './keep-pane-focus';
import ErrorBoundary from '../ErrorBoundary';
import { useStore } from '../../store';
import { sidebarTextScale } from '../../store/settings-slice';
import { useT } from '../../i18n';
import { getStoredWorkspaceLabel } from '../SplitPane/use-osc-title';
import '../../styles/sidebar.css';
import '../../styles/trace.css';

interface ContextMenuState {
  x: number;
  y: number;
  workspaceId: WorkspaceId;
}

interface SidebarProps {
  dockedPanel?: React.ReactNode;
  workspaces: WorkspaceInfo[];
  activeWorkspaceId: WorkspaceId | null;
  sidebarWidth: number;
  onWidthChange: (newWidth: number) => void;
  onSelect: (id: WorkspaceId) => void;
  onClose: (id: WorkspaceId) => void;
  /** With a project, the new workspace joins it (and starts in its first workspace's folder). */
  onCreate: (opts?: { project?: string; cwd?: string }) => void;
  /** A workspace from one saved layout, picked in the `+` caret menu. */
  onCreateFromLayout: (layoutId: string) => void;
  /** Open Settings on the Workspace tab, where saved layouts are managed. */
  onManageLayouts: () => void;
  onRename: (id: WorkspaceId, title: string) => void;
  onReorder: (ids: WorkspaceId[]) => void;
  onUpdateMetadata: (id: WorkspaceId, partial: Partial<WorkspaceInfo>) => void;
  hookActivity?: Record<string, { lastTool: string; toolCount: number; lastSeen: number }>;
  claudeActivity?: Record<string, any>;
  /** surfaceId → declared agent state (issue #128). */
  agentStates?: Record<string, any>;
  onSaveSession?: (name: string) => void;
  onLoadSession?: (name: string) => void;
  onCollapse?: () => void;
  onFocusAgentPane?: (wsId: WorkspaceId, paneId: PaneId) => void;
  /** Jump to one agent — selects its workspace AND raises its tab. */
  onFocusAgent?: (entry: AgentRosterEntry) => void;
  onOpenAgentNavigator?: () => void;
}

export default function Sidebar({
  dockedPanel,
  workspaces,
  activeWorkspaceId,
  sidebarWidth,
  onWidthChange,
  onSelect,
  onClose,
  onCreate,
  onCreateFromLayout,
  onManageLayouts,
  onRename,
  onReorder,
  onUpdateMetadata,
  hookActivity,
  claudeActivity,
  agentStates,
  onSaveSession,
  onLoadSession,
  onCollapse,
  onFocusAgentPane,
  onFocusAgent,
  onOpenAgentNavigator,
}: SidebarProps) {
  const t = useT();
  const rawPanelRatio = useStore((s) => s.workspacePrefs?.explorerSidebarRatio ?? 0.45);
  const panelRatio = Number.isFinite(rawPanelRatio) ? Math.max(0.15, Math.min(0.75, rawPanelRatio)) : 0.45;
  const textScale = useStore((s) => sidebarTextScale(s.sidebarPrefs.textScale));
  const [draggedId, setDraggedId] = useState<WorkspaceId | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: WorkspaceId; edge: DropEdge } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [sessionMenuMode, setSessionMenuMode] = useState<'load' | 'save' | null>(null);
  const [showWorktreeModal, setShowWorktreeModal] = useState(false);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);
  const collapsedProjects = useStore((s) => s.sidebarPrefs.collapsedProjects) ?? [];
  const savedProjects = useStore((s) => s.sidebarPrefs.projects);
  // Fork: pinned workspaces get their own section on top, archived ones a collapsed one at the bottom.
  const archivedList = workspaces.filter((w) => w.archived);
  const pinnedList = workspaces.filter((w) => w.pinned && !w.archived);
  const groups = groupWorkspacesByProject(workspaces.filter((w) => !w.pinned && !w.archived), savedProjects);
  const [showArchived, setShowArchived] = useState(false);
  // No project anywhere: no headers, the sidebar looks exactly as before.
  const showHeaders = groups.some((g) => g.project !== null) || pinnedList.length > 0 || archivedList.length > 0;
  const sectionKey = (project: string | null) => project ?? '';
  const [newProjectName, setNewProjectName] = useState<string | null>(null);

  // The saved list is what makes a project outlive its last workspace.
  const updateSavedProjects = useCallback((fn: (current: string[]) => string[]) => {
    const raw = useStore.getState().sidebarPrefs.projects;
    useStore.getState().setSidebarPrefs({ projects: fn(Array.isArray(raw) ? raw : []) });
  }, []);
  const addSavedProject = useCallback((name: string) => {
    updateSavedProjects((cur) => (cur.includes(name) ? cur : [...cur, name]));
  }, [updateSavedProjects]);

  const projectFolders = useStore((s) => s.sidebarPrefs.projectFolders) ?? {};
  const setProjectFolder = useCallback((name: string, folder: string | null) => {
    const { [name]: _old, ...rest } = useStore.getState().sidebarPrefs.projectFolders ?? {};
    useStore.getState().setSidebarPrefs({ projectFolders: folder ? { ...rest, [name]: folder } : rest });
  }, []);
  // Fork: login profiles (see src/main/logins.ts).
  const logins = useStore((s) => s.sidebarPrefs.logins) ?? [];
  const projectLogins = useStore((s) => s.sidebarPrefs.projectLogins) ?? {};
  const setProjectLogin = useCallback((name: string, login: string | null) => {
    const { [name]: _old, ...rest } = useStore.getState().sidebarPrefs.projectLogins ?? {};
    useStore.getState().setSidebarPrefs({ projectLogins: login ? { ...rest, [name]: login } : rest });
  }, []);
  const addLogin = useCallback((name: string) => {
    const cur = useStore.getState().sidebarPrefs.logins ?? [];
    if (!cur.includes(name)) useStore.getState().setSidebarPrefs({ logins: [...cur, name] });
  }, []);
  const projectLoginChoices = (project: string): LoginChoice[] => [
    { key: '', label: t('sidebar.loginSystem'), selected: !projectLogins[project], pick: () => setProjectLogin(project, null) },
    ...logins.map((l) => ({ key: l, label: l, selected: projectLogins[project] === l, pick: () => setProjectLogin(project, l) })),
  ];
  const workspaceLoginChoices = (ws: WorkspaceInfo): LoginChoice[] => {
    const inherited = ws.project ? projectLogins[ws.project] : undefined;
    return [
      { key: ':inherit', label: `${t('sidebar.loginInherit')} (${inherited ?? t('sidebar.loginSystem')})`, selected: ws.login === undefined, pick: () => onUpdateMetadata(ws.id, { login: undefined }) },
      { key: ':system', label: t('sidebar.loginSystem'), selected: ws.login === '', pick: () => onUpdateMetadata(ws.id, { login: '' }) },
      ...logins.map((l) => ({ key: l, label: l, selected: ws.login === l, pick: () => onUpdateMetadata(ws.id, { login: l }) })),
    ];
  };

  /** Native folder picker; null when cancelled. */
  const pickFolder = async (): Promise<string | null> => {
    const res = await window.wmux?.system?.pickFolder?.();
    return res && !res.canceled && res.path ? String(res.path) : null;
  };

  const submitNewProject = () => {
    const name = newProjectName?.trim();
    setNewProjectName(null);
    if (!name) return;
    addSavedProject(name);
    // The folder is optional: cancelling the picker still creates the project.
    void pickFolder().then((folder) => { if (folder) setProjectFolder(name, folder); });
  };

  // ── Project drag: a header dragged onto any part of a section (its header,
  // its rows, the list below) moves the project to that section's place.
  const [draggedProject, setDraggedProject] = useState<string | null>(null);
  // undefined = no highlight; null = the "No project" header.
  const [headerDrop, setHeaderDrop] = useState<string | null | undefined>(undefined);
  const projectOrder = groups.map((g) => g.project).filter((p): p is string => p !== null);
  const lastProject = projectOrder[projectOrder.length - 1] ?? null;
  const endProjectDrag = () => { setDraggedProject(null); setHeaderDrop(undefined); };
  /** `target` null (ungrouped rows, empty list space) = move to the end. */
  const dropProjectOn = (target: string | null) => {
    const from = draggedProject;
    endProjectDrag();
    const to = target ?? lastProject;
    if (from && to && from !== to) updateSavedProjects(() => moveProject(projectOrder, from, to));
  };

  const toggleProject = useCallback((project: string | null) => {
    const key = sectionKey(project);
    const current = useStore.getState().sidebarPrefs.collapsedProjects ?? [];
    useStore.getState().setSidebarPrefs({
      collapsedProjects: current.includes(key) ? current.filter((p) => p !== key) : [...current, key],
    });
  }, []);

  const handleSetProject = useCallback(
    (id: WorkspaceId, project: string | null) => {
      onUpdateMetadata(id, { project: project ?? undefined });
      if (project) addSavedProject(project);
    },
    [onUpdateMetadata, addSavedProject],
  );

  const handleRenameProject = useCallback(
    (from: string, to: string) => {
      workspaces.filter((w) => projectOf(w) === from).forEach((w) => onUpdateMetadata(w.id, { project: to }));
      updateSavedProjects((cur) => {
        const renamed = cur.map((p) => (p === from ? to : p));
        const withNew = renamed.includes(to) ? renamed : [...renamed, to];
        return withNew.filter((p, i) => withNew.indexOf(p) === i);
      });
      const current = useStore.getState().sidebarPrefs.collapsedProjects ?? [];
      if (current.includes(from)) {
        useStore.getState().setSidebarPrefs({ collapsedProjects: current.map((p) => (p === from ? to : p)) });
      }
      const folder = useStore.getState().sidebarPrefs.projectFolders?.[from];
      if (folder) { setProjectFolder(from, null); setProjectFolder(to, folder); }
    },
    [workspaces, onUpdateMetadata, updateSavedProjects, setProjectFolder],
  );

  // ── Orchestration IPC subscription ──────────────────────────────────────
  // Main process pushes wmux-orchestrator state.json updates; we mirror them
  // in the Zustand store so OrchestrationPanel re-renders on each change.
  useEffect(() => {
    const setOrchestration = useStore.getState().setOrchestration;
    const clearOrchestration = useStore.getState().clearOrchestration;
    const api = (window as any).wmux?.orchestration;
    if (!api) return;
    const offUpdate = api.onUpdate?.((state: any) => {
      if (state) setOrchestration(state);
    });
    const offClear = api.onClear?.(() => {
      clearOrchestration();
    });
    return () => {
      offUpdate?.();
      offClear?.();
    };
  }, []);

  // ── Resize ───────────────────────────────────────────────────────────────
  const handleResizeDelta = useCallback(
    (delta: number) => {
      const proposed = sidebarWidth + delta;
      // Dragging below 80px auto-collapses
      if (proposed < 80) {
        onCollapse?.();
        return;
      }
      const newWidth = Math.min(600, Math.max(140, proposed));
      onWidthChange(newWidth);
    },
    [sidebarWidth, onWidthChange, onCollapse],
  );

  // ── Drag-and-drop ────────────────────────────────────────────────────────
  // Dropping a row into another section moves it into that section's project.
  const adoptProjectOf = useCallback((draggedWsId: WorkspaceId, targetWsId: WorkspaceId) => {
    const dragged = workspaces.find((w) => w.id === draggedWsId);
    const target = workspaces.find((w) => w.id === targetWsId);
    if (!dragged || !target || projectOf(dragged) === projectOf(target)) return;
    onUpdateMetadata(draggedWsId, { project: projectOf(target) ?? undefined });
  }, [workspaces, onUpdateMetadata]);

  const handleDragStart = useCallback((e: React.DragEvent, id: WorkspaceId) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  // The marker follows the pointer's half of the row, not the drag direction —
  // see ./reorder.ts for why the direction-derived version was wrong downwards
  // (issue #124).
  const handleDragOver = useCallback((e: React.DragEvent, id: WorkspaceId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedProject) {
      const ws = workspaces.find((w) => w.id === id);
      setHeaderDrop((ws && projectOf(ws)) ?? lastProject);
      return;
    }
    if (id === draggedId) {
      setDropTarget(null);
      return;
    }
    const edge = edgeForPointer(e.clientY, e.currentTarget.getBoundingClientRect());
    setDropTarget((prev) => (prev?.id === id && prev.edge === edge ? prev : { id, edge }));
  }, [draggedId, draggedProject, workspaces, lastProject]);

  const handleDrop = useCallback(
    (e: React.DragEvent, targetId: WorkspaceId) => {
      e.preventDefault();
      if (draggedProject) {
        const ws = workspaces.find((w) => w.id === targetId);
        dropProjectOn(ws ? projectOf(ws) : null);
        return;
      }
      const edge = dropTarget?.id === targetId
        ? dropTarget.edge
        : edgeForPointer(e.clientY, e.currentTarget.getBoundingClientRect());

      if (draggedId) {
        const reordered = reorderByDrop(workspaces.map((w) => w.id), draggedId, targetId, edge);
        if (reordered) onReorder(reordered);
        adoptProjectOf(draggedId, targetId);
      }

      setDraggedId(null);
      setDropTarget(null);
    },
    [draggedId, draggedProject, dropTarget, workspaces, onReorder, adoptProjectOf, dropProjectOn],
  );

  const handleDragEnd = useCallback(() => {
    setDraggedId(null);
    setDropTarget(null);
    setHeaderDrop(undefined);
  }, []);

  // The list's own half of the drag (#330): a pointer below the last row, in
  // the padding or in a gap between rows is over no row, so nothing accepted the
  // drag and the drop was refused — "move to the end" silently did nothing. A row
  // that handled the event has already called preventDefault, so this only acts
  // on what fell through, and maps it onto the nearest row edge.
  const listDropTarget = useCallback((e: React.DragEvent): { id: WorkspaceId; edge: DropEdge } | null => {
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-workspace-id]')).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.workspaceId as WorkspaceId, top: r.top, height: r.height };
    });
    return edgeForListPointer(e.clientY, rows);
  }, []);

  const handleListDragOver = useCallback((e: React.DragEvent) => {
    if (e.defaultPrevented) return;
    if (draggedProject) {
      e.preventDefault();
      setHeaderDrop(lastProject);
      return;
    }
    if (!draggedId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const target = listDropTarget(e);
    if (!target || target.id === draggedId) {
      setDropTarget(null);
      return;
    }
    setDropTarget((prev) => (prev?.id === target.id && prev.edge === target.edge ? prev : target));
  }, [draggedId, draggedProject, lastProject, listDropTarget]);

  const handleListDrop = useCallback((e: React.DragEvent) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    if (draggedProject) { dropProjectOn(null); return; }
    const target = listDropTarget(e);
    if (draggedId && target) {
      const reordered = reorderByDrop(workspaces.map((w) => w.id), draggedId, target.id, target.edge);
      if (reordered) onReorder(reordered);
      adoptProjectOf(draggedId, target.id);
    }
    setDraggedId(null);
    setDropTarget(null);
  }, [draggedId, draggedProject, listDropTarget, workspaces, onReorder, adoptProjectOf, dropProjectOn]);

  // Leaving the list entirely retires the marker; without this it lingers on
  // the last row hovered while the pointer is somewhere else.
  const handleListDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null);
  }, []);

  // ── Context menu ─────────────────────────────────────────────────────────
  const handleContextMenu = useCallback((e: React.MouseEvent, id: WorkspaceId) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, workspaceId: id });
  }, []);

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  // ── Pin/unpin from context menu ──────────────────────────────────────────
  const handlePin = useCallback(
    (id: WorkspaceId) => {
      const ws = workspaces.find((w) => w.id === id);
      if (ws) onUpdateMetadata(id, { pinned: !ws.pinned });
    },
    [workspaces, onUpdateMetadata],
  );

  // ── Archive/unarchive (fork): archiving the active workspace moves selection to a visible one.
  const handleArchive = useCallback(
    (id: WorkspaceId) => {
      const ws = workspaces.find((w) => w.id === id);
      if (!ws) return;
      onUpdateMetadata(id, { archived: !ws.archived });
      if (!ws.archived && id === activeWorkspaceId) {
        const next = workspaces.find((w) => w.id !== id && !w.archived);
        if (next) onSelect(next.id);
      }
    },
    [workspaces, onUpdateMetadata, activeWorkspaceId, onSelect],
  );

  // ── Save as layout preset from context menu (#329) ───────────────────────
  // The RIGHT-CLICKED workspace, not the active one, suggested under its own
  // name; the dialog captures the id, so nothing changes until Save.
  const handleSaveAsLayout = useCallback(
    (id: WorkspaceId) => {
      const ws = workspaces.find((w) => w.id === id);
      if (ws) useStore.getState().requestLayoutSave(getStoredWorkspaceLabel(ws), id);
    },
    [workspaces],
  );

  // ── Color from context menu ──────────────────────────────────────────────
  const handleSetColor = useCallback(
    (id: WorkspaceId, color: string | null) => {
      onUpdateMetadata(id, { customColor: color ?? undefined });
    },
    [onUpdateMetadata],
  );

  // ── Status override from context menu (issue #81) ───────────────────────
  const handleSetStatusOverride = useCallback(
    (id: WorkspaceId, override: 'running' | 'idle' | null) => {
      onUpdateMetadata(id, { statusOverride: override ?? undefined });
    },
    [onUpdateMetadata],
  );

  // ── Move helpers ─────────────────────────────────────────────────────────
  const handleMoveUp = useCallback(
    (id: WorkspaceId) => {
      const ids = workspaces.map((w) => w.id);
      const idx = ids.indexOf(id);
      if (idx <= 0) return;
      const reordered = [...ids];
      [reordered[idx - 1], reordered[idx]] = [reordered[idx], reordered[idx - 1]];
      onReorder(reordered);
    },
    [workspaces, onReorder],
  );

  const handleMoveDown = useCallback(
    (id: WorkspaceId) => {
      const ids = workspaces.map((w) => w.id);
      const idx = ids.indexOf(id);
      if (idx === -1 || idx >= ids.length - 1) return;
      const reordered = [...ids];
      [reordered[idx], reordered[idx + 1]] = [reordered[idx + 1], reordered[idx]];
      onReorder(reordered);
    },
    [workspaces, onReorder],
  );

  const handleMoveToTop = useCallback(
    (id: WorkspaceId) => {
      const ids = workspaces.map((w) => w.id);
      const idx = ids.indexOf(id);
      if (idx <= 0) return;
      const reordered = [id, ...ids.filter((i) => i !== id)];
      onReorder(reordered);
    },
    [workspaces, onReorder],
  );

  // ── Mark as read/unread ──────────────────────────────────────────────────
  const handleMarkRead = useCallback(
    (id: WorkspaceId) => {
      onUpdateMetadata(id, { unreadCount: 0 });
    },
    [onUpdateMetadata],
  );

  const handleMarkUnread = useCallback(
    (id: WorkspaceId) => {
      const ws = workspaces.find((w) => w.id === id);
      if (ws && ws.unreadCount === 0) {
        onUpdateMetadata(id, { unreadCount: 1 });
      }
    },
    [workspaces, onUpdateMetadata],
  );

  // ── Close other workspaces ───────────────────────────────────────────────
  const handleCloseOthers = useCallback(
    (id: WorkspaceId) => {
      workspaces
        .filter((w) => w.id !== id)
        .forEach((w) => onClose(w.id));
    },
    [workspaces, onClose],
  );

  /** Plain section header (Pinned / Archived): no drag, no menu. */
  const sectionHeader = (label: string, count: number, collapsed: boolean, onToggle: () => void) => (
    <div className="sidebar__project-header" role="button" aria-expanded={!collapsed} onClick={onToggle}>
      <span className="sidebar__project-chevron">{collapsed ? '▸' : '▾'}</span>
      <span className="sidebar__project-name">{label}</span>
      <span className="sidebar__project-count">{count}</span>
    </div>
  );
  const PINNED_KEY = '\u0000pinned';
  const pinnedCollapsed = collapsedProjects.includes(PINNED_KEY);
  const renderRow = (ws: WorkspaceInfo) => (
    <WorkspaceRow
      key={ws.id}
      workspace={ws}
      isActive={ws.id === activeWorkspaceId}
      onSelect={() => onSelect(ws.id)}
      onClose={() => onClose(ws.id)}
      onRename={(newTitle) => onRename(ws.id, newTitle)}
      onContextMenu={(e) => handleContextMenu(e, ws.id)}
      draggable
      onDragStart={(e) => handleDragStart(e, ws.id)}
      onDragOver={(e) => handleDragOver(e, ws.id)}
      onDrop={(e) => handleDrop(e, ws.id)}
      onDragEnd={handleDragEnd}
      dropEdge={dropTarget?.id === ws.id ? dropTarget.edge : null}
      hookActivity={hookActivity}
      claudeActivity={claudeActivity}
      agentStates={agentStates}
      onFocusAgentPane={(paneId) => onFocusAgentPane?.(ws.id, paneId)}
    />
  );

  return (
    <div
      className="sidebar"
      // The custom property, not a `zoom`: zoom would scale the resizable
      // width and every icon too, while #319 asks for the TEXT only.
      style={{ width: sidebarWidth, '--sidebar-text-scale': textScale } as React.CSSProperties}
      onMouseDown={keepPaneFocus}
    >
      <ErrorBoundary label="agent-roster" silent>
        <AgentRosterBanner onFocusAgent={onFocusAgent} onOpenNavigator={onOpenAgentNavigator} />
      </ErrorBoundary>

      <ErrorBoundary label="orchestration" silent>
        <OrchestrationPanel />
      </ErrorBoundary>

      <div
        className="sidebar__list"
        onDragOver={handleListDragOver}
        onDrop={handleListDrop}
        onDragLeave={handleListDragLeave}
        onDoubleClick={(e) => {
          // Empty list space only — never a row, its controls, or a drag.
          if (e.button === 0 && e.target === e.currentTarget && !draggedId) onCreate();
        }}
      >
        {pinnedList.length > 0 && (
          <>
            {sectionHeader(t('sidebar.pinnedSection'), pinnedList.length, pinnedCollapsed, () => toggleProject(PINNED_KEY))}
            {pinnedList.filter((ws) => !pinnedCollapsed || ws.id === activeWorkspaceId).map(renderRow)}
          </>
        )}
        {groups.map((group) => {
          const collapsed = showHeaders && collapsedProjects.includes(sectionKey(group.project));
          return (
            <React.Fragment key={`project:${sectionKey(group.project)}`}>
              {showHeaders && (
                <ProjectHeader
                  project={group.project}
                  count={group.workspaces.length}
                  unread={group.workspaces.reduce((n, w) => n + (w.unreadCount || 0), 0)}
                  collapsed={collapsed}
                  onToggle={() => toggleProject(group.project)}
                  onRename={(to) => group.project !== null && handleRenameProject(group.project, to)}
                  onCreateHere={() => {
                    if (group.project === null) return;
                    // Expand so the new workspace is visible, then open it in the project's folder.
                    if (collapsed) toggleProject(group.project);
                    onCreate({ project: group.project, cwd: projectFolders[group.project] ?? group.workspaces[0]?.cwd });
                  }}
                  onUngroup={() => {
                    group.workspaces.forEach((w) => onUpdateMetadata(w.id, { project: undefined }));
                    updateSavedProjects((cur) => cur.filter((p) => p !== group.project));
                    if (group.project !== null) setProjectFolder(group.project, null);
                  }}
                  onDelete={() => {
                    // Direct closeWorkspace: the user already confirmed once for the whole project.
                    group.workspaces.forEach((w) => useStore.getState().closeWorkspace(w.id));
                    updateSavedProjects((cur) => cur.filter((p) => p !== group.project));
                    if (group.project !== null) setProjectFolder(group.project, null);
                  }}
                  login={group.project !== null ? projectLogins[group.project] : undefined}
                  loginChoices={group.project !== null ? projectLoginChoices(group.project) : []}
                  onCreateLogin={(name) => { addLogin(name); if (group.project !== null) setProjectLogin(group.project, name); }}
                  folder={group.project !== null ? projectFolders[group.project] : undefined}
                  onPickFolder={() => {
                    const name = group.project;
                    if (name !== null) void pickFolder().then((f) => { if (f) setProjectFolder(name, f); });
                  }}
                  onClearFolder={() => { if (group.project !== null) setProjectFolder(group.project, null); }}
                  onCreateInFolder={() => {
                    const name = group.project;
                    if (name === null) return;
                    void pickFolder().then((cwd) => {
                      if (!cwd) return;
                      if (collapsed) toggleProject(name);
                      onCreate({ project: name, cwd });
                    });
                  }}
                  dropActive={headerDrop !== undefined && headerDrop === (draggedProject ? group.project ?? lastProject : group.project)}
                  drag={{
                    onStart: () => { if (group.project !== null) setDraggedProject(group.project); },
                    onOver: (e) => {
                      if (!draggedProject && !draggedId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setDropTarget(null);
                      setHeaderDrop(draggedProject ? group.project ?? lastProject : group.project);
                    },
                    onDrop: (e) => {
                      if (!draggedProject && !draggedId) return;
                      e.preventDefault();
                      if (draggedProject) { dropProjectOn(group.project); return; }
                      // A workspace dropped on a header joins that section — the only way into an empty project.
                      if (draggedId) onUpdateMetadata(draggedId, { project: group.project ?? undefined });
                      handleDragEnd();
                    },
                    onEnd: endProjectDrag,
                  }}
                />
              )}
              {/* A collapsed section still shows the active workspace, so selecting never hides it. */}
              {group.workspaces.filter((ws) => !collapsed || ws.id === activeWorkspaceId).map(renderRow)}
            </React.Fragment>
          );
        })}
        <RoutinesSection />
        {archivedList.length > 0 && (
          <>
            {sectionHeader(t('sidebar.archivedSection'), archivedList.length, !showArchived, () => setShowArchived((v) => !v))}
            {archivedList.filter((ws) => showArchived || ws.id === activeWorkspaceId).map(renderRow)}
          </>
        )}
      </div>

      <div className="sidebar__footer">
        {newProjectName !== null && (
          <div className="sidebar__new-project">
            <input
              autoFocus
              className="ctx-menu__rename-input"
              placeholder={t('sidebar.newProjectPlaceholder')}
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitNewProject();
                if (e.key === 'Escape') setNewProjectName(null);
              }}
              onBlur={submitNewProject}
            />
          </div>
        )}
        <button
          className="sidebar__footer-btn"
          onClick={() => { void pickFolder().then((cwd) => { if (cwd) onCreate({ cwd }); }); }}
          title={t('sidebar.openFolder')}
          aria-label={t('sidebar.openFolder')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1"/><path d="M2 13h10"/><path d="m9 16 3-3-3-3"/></svg>
        </button>
        <button
          className="sidebar__footer-btn"
          onClick={() => setNewProjectName(newProjectName === null ? '' : null)}
          title={t('sidebar.newProject')}
          aria-label={t('sidebar.newProject')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M17.5 14v7"/><path d="M14 17.5h7"/></svg>
        </button>
        <button
          className="sidebar__footer-btn"
          onClick={() => setSessionMenuMode(sessionMenuMode === 'save' ? null : 'save')}
          title={t('sidebar.saveSession', 'Save session')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>
        </button>
        <button
          className="sidebar__footer-btn"
          onClick={() => setSessionMenuMode(sessionMenuMode === 'load' ? null : 'load')}
          title={t('sidebar.loadSession', 'Load session')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>
        </button>
        <NewWorkspaceButton
          onCreate={onCreate}
          onCreateFromLayout={onCreateFromLayout}
          onManageLayouts={onManageLayouts}
          onNewWorktree={() => setShowWorktreeModal(true)}
        />
        {sessionMenuMode && (
          <SessionMenu
            mode={sessionMenuMode}
            onSelect={(name) => {
              if (sessionMenuMode === 'save') onSaveSession?.(name);
              else onLoadSession?.(name);
              setSessionMenuMode(null);
            }}
            onClose={() => setSessionMenuMode(null)}
          />
        )}
      </div>

      <SidebarResizeHandle onWidthChange={handleResizeDelta} />
      {dockedPanel && <>
        <SplitDivider direction="vertical" onRatioChange={(delta) => {
          useStore.getState().setWorkspacePrefs({ explorerSidebarRatio: Math.max(0.15, Math.min(0.75, panelRatio - delta)) });
        }} />
        <div className="sidebar__docked" style={{ height: `${panelRatio * 100}%`, flexShrink: 0, minHeight: 0, overflow: 'hidden' }}>
          {dockedPanel}
        </div>
      </>}

      {contextMenu && (
        <WorkspaceContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          workspaceId={contextMenu.workspaceId}
          workspace={workspaces.find((w) => w.id === contextMenu.workspaceId)!}
          onClose={closeContextMenu}
          onPin={handlePin}
          onArchive={handleArchive}
          onRename={onRename}
          onSaveAsLayout={handleSaveAsLayout}
          onSetColor={handleSetColor}
          onSetStatusOverride={handleSetStatusOverride}
          onMoveUp={handleMoveUp}
          onMoveDown={handleMoveDown}
          onMoveToTop={handleMoveToTop}
          onCloseWorkspace={(id) => { onClose(id); closeContextMenu(); }}
          onCloseOthers={(id) => { handleCloseOthers(id); closeContextMenu(); }}
          onMarkRead={handleMarkRead}
          onMarkUnread={handleMarkUnread}
          projects={projectNames(workspaces, savedProjects)}
          onSetProject={handleSetProject}
          loginChoices={workspaceLoginChoices(workspaces.find((w) => w.id === contextMenu.workspaceId)!)}
          onCreateLogin={(name) => { addLogin(name); onUpdateMetadata(contextMenu.workspaceId, { login: name }); }}
        />
      )}

      {showWorktreeModal && (
        <NewWorktreeModal
          onClose={() => setShowWorktreeModal(false)}
          cwd={activeWorkspace?.cwd}
        />
      )}
    </div>
  );
}
