export function buildFrontChannelLogoutUri(options: {
  logoutUri: string;
  issuer?: string;
  sessionId?: string;
}): string {
  const { logoutUri, issuer, sessionId } = options;
  if (issuer === undefined && sessionId === undefined) {
    return logoutUri;
  }
  if (issuer === undefined || sessionId === undefined) {
    throw new TypeError('A front-channel logout URI carries both iss and sid, or neither');
  }
  const url = new URL(logoutUri);
  url.searchParams.append('iss', issuer);
  url.searchParams.append('sid', sessionId);
  return url.toString();
}

export function isRegistrableFrontChannelLogoutUri(
  logoutUri: string,
  options: { redirectUris: readonly string[]; allowHttp: boolean },
): boolean {
  let url: URL;
  try {
    url = new URL(logoutUri);
  } catch {
    return false;
  }
  if (logoutUri.includes('#')) return false;
  if (url.protocol !== 'https:' && !(options.allowHttp && url.protocol === 'http:')) return false;
  return options.redirectUris.some((redirectUri) => {
    try {
      return new URL(redirectUri).origin === url.origin;
    } catch {
      return false;
    }
  });
}
