import { appendAuthorizationResponse, getJwaAlgorithm, signJwt, type SigningKey } from '../../core/index.js';

const MIN_LIFETIME_SECONDS = 5;

const MAX_LIFETIME_SECONDS = 600;

const DEFAULT_LIFETIME_SECONDS = 60;
export function assertJarmLifetimeSeconds(value: number): void {
  if (
    !Number.isInteger(value) ||
    value < MIN_LIFETIME_SECONDS ||
    value > MAX_LIFETIME_SECONDS
  ) {
    throw new Error(
      `jarmConfig.jarmResponseLifetimeSeconds must be an integer between ${MIN_LIFETIME_SECONDS} and ${MAX_LIFETIME_SECONDS} seconds (JARM Section 2.1), got ${value}`,
    );
  }
}


export async function createJarmResponseJwt(options: {
  issuer: string;
  clientId: string;
  parameters: Record<string, string | undefined>;
  signingKey: SigningKey;
  signingAlg?: 'RS256' | 'ES256';
  lifetimeSeconds?: number;
  now?: Date;
}): Promise<string> {
  const lifetimeSeconds = options.lifetimeSeconds ?? DEFAULT_LIFETIME_SECONDS;
  const issuedAtSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);

  const claims: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(options.parameters)) {
    if (value !== undefined) {
      claims[name] = value;
    }
  }
  // [^jarm.response-jwt.1]
  claims['iss'] = options.issuer;
  claims['aud'] = options.clientId;
  claims['exp'] = issuedAtSeconds + lifetimeSeconds;

  const alg = options.signingAlg ?? 'RS256';
  if (getJwaAlgorithm(options.signingKey.privateKey) !== alg) throw new Error('Signing algorithm does not match key');
  return signJwt({ alg, kid: options.signingKey.keyId }, claims, options.signingKey.privateKey);
}

export function buildJarmRedirectUrl(redirectUri: string, responseJwt: string): string {
  return appendAuthorizationResponse(redirectUri, new URLSearchParams({ response: responseJwt }));
}
