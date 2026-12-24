export async function computeSessionState(options: {
  clientId: string;
  origin: string;
  browserState: string;
  salt: string;
}): Promise<string> {
  const { clientId, origin, browserState, salt } = options;
  if (/\s/.test(salt) || salt.includes('.')) {
    throw new TypeError('The salt of a session_state contains no space and no period');
  }
  const input = `${clientId} ${origin} ${browserState} ${salt}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex}.${salt}`;
}

export function originOf(uri: string): string | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return url.origin;
}
