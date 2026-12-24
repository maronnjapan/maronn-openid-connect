export function splitScope(scopeValue: string): string[] {
  return scopeValue.split(' ').filter((value) => value.length > 0);
}

export function parseScope(scopeValue: string): string[] {
  return [...new Set(splitScope(scopeValue))];
}

export function findUnregisteredClientScopes(
  requested: readonly string[],
  registered: readonly string[] | undefined,
): string[] {
  if (registered === undefined) return [];
  return requested.filter((scope) => !registered.includes(scope));
}
