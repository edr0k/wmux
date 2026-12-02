// Fork: which login profile a workspace's terminals start with.
// The workspace's own choice wins ('' = the system login on purpose);
// otherwise the project's; otherwise none.
export function loginFor(
  ws: { login?: string; project?: string } | undefined,
  projectLogins: Record<string, string> | undefined,
): string | undefined {
  if (!ws) return undefined;
  if (ws.login !== undefined) return ws.login || undefined;
  return (ws.project && projectLogins?.[ws.project]) || undefined;
}
