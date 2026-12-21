// Fork: ▶ Run for a .py file — a terminal split below the code pane, in the
// file's folder. A second click reuses that terminal while it is still open.

import { useStore } from '../../store';
import { findSurfaceOwner } from '../../store/split-utils';
import type { SurfaceId } from '../../../shared/types';

const runTerminals = new Map<SurfaceId, SurfaceId>();

/** `python "<file>"` — double quotes work in pwsh, cmd and bash alike. */
export function pythonRunCommand(filePath: string): string {
  return `python "${filePath.replace(/"/g, '')}"`;
}

export function runPythonFile(codeSurfaceId: SurfaceId, filePath: string, fileName: string): void {
  const state = useStore.getState();
  const owner = findSurfaceOwner(state.workspaces, codeSurfaceId);
  if (!owner || !filePath) return;
  const command = pythonRunCommand(filePath);
  const existing = runTerminals.get(codeSurfaceId);
  if (existing && findSurfaceOwner(state.workspaces, existing)) {
    // PTY ids are surface ids.
    window.wmux.pty.write(existing, command + '\r');
    return;
  }
  const dir = filePath.replace(/[\\/][^\\/]*$/, '');
  const id = state.addSurface(owner.workspaceId, owner.paneId, 'terminal', {
    cwd: dir,
    startupCommands: [command],
    defaultTitle: `▶ ${fileName}`,
  });
  if (!id) return;
  state.splitAndMoveSurface(owner.workspaceId, owner.paneId, owner.paneId, id, 'down');
  runTerminals.set(codeSurfaceId, id);
}
