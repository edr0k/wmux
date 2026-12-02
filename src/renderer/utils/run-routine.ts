// Fork: start a fired wmux routine (src/main/wmux-routines.ts) in a terminal.
// 'workspace' target: a new pane in the workspace with that title, so a busy
// terminal is never typed into; missing workspace falls back to a new one.
import { useStore } from '../store';
import { createLeaf } from '../store/split-utils';
import type { WmuxRoutine } from '../../shared/types';

export function runRoutine(fire: { routine: WmuxRoutine; command: string }): void {
  const { routine: r, command } = fire;
  const store = useStore.getState();
  const notify = (text: string) => (window as any).wmux?.notification?.fire({ surfaceId: '', text, title: 'wmux' });

  if (r.target === 'workspace' && r.workspaceTitle) {
    const ws = store.workspaces.find((w) => w.title === r.workspaceTitle && !w.archived);
    const split = (window as any).__wmux_splitPane;
    if (ws && split?.({ workspaceId: ws.id, startupCommands: [command] })) {
      notify(`Rotina "${r.name}" iniciada em ${ws.title}`);
      return;
    }
  }

  const leaf = createLeaf();
  leaf.surfaces[0] = { ...leaf.surfaces[0], startupCommands: [command] };
  const time = new Date().toTimeString().slice(0, 5);
  store.createWorkspace({
    title: `${r.name} · ${time}`,
    titleIsDefault: false,
    project: r.project,
    cwd: r.cwd ?? (r.project ? store.sidebarPrefs.projectFolders?.[r.project] : undefined),
    splitTree: leaf,
  });
  notify(`Rotina "${r.name}" iniciada`);
}
