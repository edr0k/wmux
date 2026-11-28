import type { WorkspaceInfo } from '../../../shared/types';

export interface ProjectGroup {
  /** null = workspaces with no project, always the last group. */
  project: string | null;
  workspaces: WorkspaceInfo[];
}

// session.json is user-editable: anything that is not a non-blank string means "no project".
export function projectOf(ws: WorkspaceInfo): string | null {
  const raw: unknown = ws?.project;
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  return name === '' ? null : name;
}

/**
 * Sections for the sidebar. Rendering only: the global order stays the single
 * `workspaces` list, so reordering and persistence are untouched. Projects
 * appear in the order of their first workspace; ungrouped ones go last.
 */
export function groupWorkspacesByProject(workspaces: WorkspaceInfo[]): ProjectGroup[] {
  const groups: ProjectGroup[] = [];
  const byName = new Map<string, ProjectGroup>();
  const ungrouped: WorkspaceInfo[] = [];

  for (const ws of workspaces) {
    const name = projectOf(ws);
    if (name === null) {
      ungrouped.push(ws);
      continue;
    }
    let group = byName.get(name);
    if (!group) {
      group = { project: name, workspaces: [] };
      byName.set(name, group);
      groups.push(group);
    }
    group.workspaces.push(ws);
  }

  if (ungrouped.length > 0) groups.push({ project: null, workspaces: ungrouped });
  return groups;
}

export function projectNames(workspaces: WorkspaceInfo[]): string[] {
  return groupWorkspacesByProject(workspaces)
    .map((g) => g.project)
    .filter((p): p is string => p !== null);
}
