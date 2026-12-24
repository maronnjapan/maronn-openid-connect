import {
  type SigningKey,
  exportJwks,
  extractAlgorithmParamsFromJwk,
  type JwkSet,
} from '../../../core/index.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'export-jwks',
  endpoint: 'jwks',
  kind: 'transform',
  label: '公開鍵を JWK Set にまとめる',
  spec: 'RFC 7517 §5',
  function: 'buildJwksDocument',
  consumes: ['keys'],
  produces: ['jwks'],
  removable: false,
});

export async function buildJwksDocument(keys: SigningKey[]): Promise<JwkSet> {
  if (keys.length === 0) {
    throw new Error('No signing key is registered');
  }

  // [^jwks.export-jwks.1]
  const seenKids = new Set<string>();
  const entries: { publicKey: CryptoKey; keyId?: string }[] = [];
  for (const key of keys) {
    if (seenKids.has(key.keyId)) continue;
    seenKids.add(key.keyId);
    const jwk = key.publicJwk as JsonWebKey;
    const algParams = extractAlgorithmParamsFromJwk(jwk);
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      algParams,
      true,
      ['verify'],
    );
    entries.push({ publicKey, keyId: key.keyId });
  }

  return exportJwks(entries);
}
