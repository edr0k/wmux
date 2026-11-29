import type { WorkspaceInfo } from '../../../shared/types';

export interface ProjectGroup {
  /** null = workspaces with no project, always the last group. */
  project: string | null;
  workspaces: WorkspaceInfo[];
}

// session.json and settings are user-editable: anything that is not a non-blank string means "no project".
export function cleanProject(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  return name === '' ? null : name;
}

export function projectOf(ws: WorkspaceInfo): string | null {
  return cleanProject(ws?.project);
}

/**
 * Sections for the sidebar. Rendering only: the global order stays the single
 * `workspaces` list, so reordering and persistence are untouched.
 * `known` is the saved project list: those come first, in its order, even when
 * empty; projects found only on workspaces follow in order of first appearance;
 * ungrouped workspaces go last.
 */
export function groupWorkspacesByProject(workspaces: WorkspaceInfo[], known: unknown[] = []): ProjectGroup[] {
  const groups: ProjectGroup[] = [];
  const byName = new Map<string, ProjectGroup>();
  const ungrouped: WorkspaceInfo[] = [];

  const ensure = (name: string): ProjectGroup => {
    let group = byName.get(name);
    if (!group) {
      group = { project: name, workspaces: [] };
      byName.set(name, group);
      groups.push(group);
    }
    return group;
  };

  for (const raw of Array.isArray(known) ? known : []) {
    const name = cleanProject(raw);
    if (name !== null) ensure(name);
  }

  for (const ws of workspaces) {
    const name = projectOf(ws);
    if (name === null) ungrouped.push(ws);
    else ensure(name).workspaces.push(ws);
  }

  if (ungrouped.length > 0) groups.push({ project: null, workspaces: ungrouped });
  return groups;
}

export function projectNames(workspaces: WorkspaceInfo[], known: unknown[] = []): string[] {
  return groupWorkspacesByProject(workspaces, known)
    .map((g) => g.project)
    .filter((p): p is string => p !== null);
}

/** `order` with `from` moved to where `to` sits (before it when moving up, after it when moving down). */
export function moveProject(order: string[], from: string, to: string): string[] {
  const fromIndex = order.indexOf(from);
  const toIndex = order.indexOf(to);
  if (fromIndex < 0 || toIndex < 0 || from === to) return order;
  const next = order.filter((p) => p !== from);
  next.splice(toIndex, 0, from);
  return next;
}
