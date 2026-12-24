export const STANDARD_SCOPES: readonly string[] = ['openid', 'profile', 'email', 'address', 'phone', 'offline_access'];

export const CUSTOM_SCOPES: readonly string[] = [];

export const ADVERTISED_SCOPES: readonly string[] = ['openid', 'profile', 'email', 'address', 'phone', ...CUSTOM_SCOPES];

export const RESTRICTED_SCOPE_SUBJECTS: Record<string, readonly string[]> = {
};

export async function resolveGrantableScopes(
  requested: readonly string[],
  subject: string,
): Promise<string[]> {
  return requested.filter((scope) => {
    const allowedSubjects = RESTRICTED_SCOPE_SUBJECTS[scope];
    return allowedSubjects === undefined || allowedSubjects.includes(subject);
  });
}

export function findUnsupportedScopes(requested: readonly string[]): string[] {
  if (CUSTOM_SCOPES.length === 0) return [];
  return requested.filter((scope) => !STANDARD_SCOPES.includes(scope) && !CUSTOM_SCOPES.includes(scope));
}
