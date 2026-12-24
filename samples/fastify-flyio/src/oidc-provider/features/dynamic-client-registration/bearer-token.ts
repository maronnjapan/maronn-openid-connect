const BEARER_HEADER = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i;

export function readBearerToken(authorizationHeader: string | null | undefined): string | undefined {
  if (authorizationHeader === undefined || authorizationHeader === null) {
    return undefined;
  }
  const match = BEARER_HEADER.exec(authorizationHeader);
  return match ? (match[1] as string) : undefined;
}
