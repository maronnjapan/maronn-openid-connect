import { getJwaAlgorithm, signJwt, type SigningKey, type IntrospectionResponse } from '../../core/index.js';

export const TOKEN_INTROSPECTION_JWT_TYP = 'token-introspection+jwt';

export async function createIntrospectionResponseJwt(options: {
  issuer: string;
  audience: string;
  introspection: IntrospectionResponse;
  signingKey: SigningKey;
  signingAlg?: 'RS256' | 'ES256';
  now?: Date;
}): Promise<string> {
  const issuedAtSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);

  // [^jwt-introspection-response.response-jwt.1]
  const claims: Record<string, unknown> = {
    iss: options.issuer,
    aud: options.audience,
    iat: issuedAtSeconds,
    token_introspection: options.introspection,
  };

  const alg = options.signingAlg ?? 'RS256';
  if (getJwaAlgorithm(options.signingKey.privateKey) !== alg) throw new Error('Signing algorithm does not match key');
  return signJwt({ typ: TOKEN_INTROSPECTION_JWT_TYP, alg, kid: options.signingKey.keyId }, claims, options.signingKey.privateKey);
}
