export function shared<T>(name: string, create: () => T): T {
  const registry = globalThis as typeof globalThis & { __oidcShared?: Map<string, unknown> };
  const values = (registry.__oidcShared ??= new Map<string, unknown>());
  if (!values.has(name)) values.set(name, create());
  return values.get(name) as T;
}
