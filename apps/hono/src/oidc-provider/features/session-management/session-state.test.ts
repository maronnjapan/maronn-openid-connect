import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeSessionState, originOf } from './session-state.js';

describe('computeSessionState', () => {
  // Session Management 1.0 §2 / §3.2: a salted hash of the Client ID, the
  // origin and the OP User Agent state, followed by the salt.
  describe('Value', () => {
    it('should hash the client, origin, browser state and salt and append the salt', async () => {
      const expected = createHash('sha256').update('client-1 https://rp.example state-1 salt-1').digest('hex');

      await expect(
        computeSessionState({ clientId: 'client-1', origin: 'https://rp.example', browserState: 'state-1', salt: 'salt-1' }),
      ).resolves.toBe(`${expected}.salt-1`);
    });

    it('should change when the browser state changes', async () => {
      const input = { clientId: 'client-1', origin: 'https://rp.example', salt: 'salt-1' };

      expect(await computeSessionState({ ...input, browserState: 'a' })).not.toBe(
        await computeSessionState({ ...input, browserState: 'b' }),
      );
    });
  });

  // §2: the Session State MUST NOT contain the space character.
  describe('Salt', () => {
    it('should reject a salt with a space or a period', async () => {
      const input = { clientId: 'c', origin: 'https://rp.example', browserState: 's' };

      await expect(computeSessionState({ ...input, salt: 'a b' })).rejects.toThrow(TypeError);
      await expect(computeSessionState({ ...input, salt: 'a.b' })).rejects.toThrow(TypeError);
    });
  });
});

describe('originOf', () => {
  // §2: the origin of the Authentication Response, as RFC 6454 §4 computes it.
  it('should return the scheme, host and non-default port of the URI', () => {
    expect(originOf('https://rp.example:8443/cb?x=1')).toBe('https://rp.example:8443');
    expect(originOf('https://rp.example:443/cb')).toBe('https://rp.example');
  });

  it('should return null for a URI it cannot parse or of another scheme', () => {
    expect(originOf('not a uri')).toBeNull();
    expect(originOf('com.example.app:/cb')).toBeNull();
  });
});
