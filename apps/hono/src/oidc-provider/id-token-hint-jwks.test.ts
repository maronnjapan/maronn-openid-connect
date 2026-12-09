import { describe, expect, it } from 'vitest';
import { signingKeysToJwkSet } from '@maronn-openid-connect/core';
import { rs256Key } from '../test-support/keys.js';
import { idTokenHintJwks } from './id-token-hint-jwks.js';

describe('idTokenHintJwks', () => {
  it('should return the public keys of the ID Token signing keys when no jwksProvider is given', async () => {
    const idTokenSigningKeys = [await rs256Key(), await rs256Key('second-key')];

    expect(await idTokenHintJwks({ jwksProvider: undefined, idTokenSigningKeys })).toEqual(
      await signingKeysToJwkSet(idTokenSigningKeys),
    );
  });

  it('should return the key set of the jwksProvider instead of the signing keys', async () => {
    const provided = await signingKeysToJwkSet([await rs256Key('provided-key')]);

    expect(await idTokenHintJwks({ jwksProvider: async () => provided, idTokenSigningKeys: [await rs256Key()] })).toBe(
      provided,
    );
  });

  it('should let the failure of the jwksProvider through', async () => {
    const jwksProvider = (): never => {
      throw new Error('JWKS is unavailable');
    };

    await expect(idTokenHintJwks({ jwksProvider, idTokenSigningKeys: [await rs256Key()] })).rejects.toThrow(
      'JWKS is unavailable',
    );
  });
});
