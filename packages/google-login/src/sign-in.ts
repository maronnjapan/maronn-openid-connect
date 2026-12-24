export const GOOGLE_GSI_CLIENT_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export const GOOGLE_SIGN_IN_ONLOAD_ID = 'g_id_onload';

export const GOOGLE_SIGN_IN_BUTTON_CLASS = 'g_id_signin';

export const GOOGLE_SIGN_IN_CSP_SOURCES = {
  scriptSrc: 'https://accounts.google.com/gsi/client',
  frameSrc: 'https://accounts.google.com/gsi/',
  connectSrc: 'https://accounts.google.com/gsi/',
  styleSrc: 'https://accounts.google.com/gsi/style',
} as const;

export interface GoogleSignInOptions {
  clientId: string;
  loginUri: string;
  nonce: string;
  loginHint?: string;
  hostedDomain?: string;
}

export interface GoogleSignInAttributes {
  id: typeof GOOGLE_SIGN_IN_ONLOAD_ID;
  'data-client_id': string;
  'data-ux_mode': 'redirect';
  'data-login_uri': string;
  'data-nonce': string;
  'data-login_hint'?: string;
  'data-hd'?: string;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export function assertGoogleLoginUri(loginUri: string): void {
  let url: URL;
  try {
    url = new URL(loginUri);
  } catch {
    throw new TypeError(`loginUri must be an absolute URL: ${loginUri}`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTNAMES.has(url.hostname))) {
    throw new TypeError(`loginUri must use https (http is allowed only for localhost): ${loginUri}`);
  }
  if (url.hash !== '') {
    throw new TypeError(`loginUri must not contain a fragment: ${loginUri}`);
  }
}

export function buildGoogleSignInAttributes(options: GoogleSignInOptions): GoogleSignInAttributes {
  if (!options.clientId) {
    throw new TypeError('clientId must not be empty');
  }
  if (!options.nonce) {
    throw new TypeError('nonce must not be empty');
  }
  assertGoogleLoginUri(options.loginUri);

  const attributes: GoogleSignInAttributes = {
    id: GOOGLE_SIGN_IN_ONLOAD_ID,
    'data-client_id': options.clientId,
    'data-ux_mode': 'redirect',
    'data-login_uri': options.loginUri,
    'data-nonce': options.nonce,
  };
  if (options.loginHint !== undefined) {
    attributes['data-login_hint'] = options.loginHint;
  }
  if (options.hostedDomain !== undefined) {
    attributes['data-hd'] = options.hostedDomain;
  }
  return attributes;
}

const HTML_ATTRIBUTE_NAME = /^[A-Za-z_:][-A-Za-z0-9_:.]*$/;

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function googleSignInAttributesToHtml(
  attributes: GoogleSignInAttributes | Readonly<Record<string, string | number | boolean | undefined>>,
): string {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined) continue;
    if (!HTML_ATTRIBUTE_NAME.test(name)) {
      throw new TypeError(`Invalid HTML attribute name: ${name}`);
    }
    parts.push(`${name}="${escapeHtmlAttribute(String(value))}"`);
  }
  return parts.join(' ');
}
