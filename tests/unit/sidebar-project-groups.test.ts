import { describe, it, expect } from 'vitest';
import { groupWorkspacesByProject, moveProject, projectNames } from '../../src/renderer/components/Sidebar/project-groups';
import type { WorkspaceInfo } from '../../src/shared/types';

const ws = (id: string, project?: unknown) =>
  ({ id, title: id, ...(project === undefined ? {} : { project }) }) as unknown as WorkspaceInfo;

const shape = (workspaces: WorkspaceInfo[]) =>
  groupWorkspacesByProject(workspaces).map((g) => [g.project, g.workspaces.map((w) => w.id)]);

describe('groupWorkspacesByProject', () => {
  it('returns one ungrouped section when no workspace has a project', () => {
    expect(shape([ws('a'), ws('b')])).toEqual([[null, ['a', 'b']]]);
  });

  it('returns nothing for no workspaces', () => {
    expect(groupWorkspacesByProject([])).toEqual([]);
  });

  it('orders projects by first appearance and keeps list order inside each', () => {
    expect(shape([ws('a', 'Life'), ws('b', 'Jarvis'), ws('c', 'Life'), ws('d')])).toEqual([
      ['Life', ['a', 'c']],
      ['Jarvis', ['b']],
      [null, ['d']],
    ]);
  });

  it('puts ungrouped workspaces last even when they come first', () => {
    expect(shape([ws('a'), ws('b', 'Life')])).toEqual([
      ['Life', ['b']],
      [null, ['a']],
    ]);
  });

  it('treats blank, padded and non-string projects as trimmed or none', () => {
    expect(shape([ws('a', '  Life '), ws('b', ''), ws('c', '   '), ws('d', 42), ws('e', 'Life')])).toEqual([
      ['Life', ['a', 'e']],
      [null, ['b', 'c', 'd']],
    ]);
  });
});

describe('groupWorkspacesByProject with saved projects', () => {
  const shapeK = (workspaces: WorkspaceInfo[], known: unknown[]) =>
    groupWorkspacesByProject(workspaces, known).map((g) => [g.project, g.workspaces.map((w) => w.id)]);

  it('shows saved projects even when empty, in saved order, before discovered ones', () => {
    expect(shapeK([ws('a', 'Jarvis'), ws('b', 'Novo'), ws('c')], ['Life', 'Jarvis'])).toEqual([
      ['Life', []],
      ['Jarvis', ['a']],
      ['Novo', ['b']],
      [null, ['c']],
    ]);
  });

  it('ignores junk and duplicates in the saved list', () => {
    expect(shapeK([], [' Life ', 'Life', '', 7, null])).toEqual([['Life', []]]);
  });

  it('tolerates a saved list that is not an array', () => {
    expect(shapeK([ws('a')], 'oops' as unknown as unknown[])).toEqual([[null, ['a']]]);
  });
});

describe('projectNames', () => {
  it('lists distinct trimmed names in first-appearance order', () => {
    expect(projectNames([ws('a', 'B'), ws('b'), ws('c', ' A'), ws('d', 'B')])).toEqual(['B', 'A']);
  });
});

describe('moveProject', () => {
  it('moves up before the target and down after it', () => {
    expect(moveProject(['A', 'B', 'C'], 'C', 'A')).toEqual(['C', 'A', 'B']);
    expect(moveProject(['A', 'B', 'C'], 'A', 'C')).toEqual(['B', 'C', 'A']);
  });
  it('ignores unknown names and self-drops', () => {
    expect(moveProject(['A', 'B'], 'X', 'A')).toEqual(['A', 'B']);
    expect(moveProject(['A', 'B'], 'A', 'A')).toEqual(['A', 'B']);
  });
});
