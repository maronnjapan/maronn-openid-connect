import { describe, expect, it, vi } from 'vitest';
import type { Feature } from './features/feature.js';
import { sessionResponseExtrasOf } from './session-response.js';

// The features of the authorization response: a test puts its own into this
// list, which stands for features/enabled.ts.
const enabled = vi.hoisted(() => ({ features: [] as Feature[] }));
vi.mock('./features/enabled.js', () => ({ features: enabled.features }));

/** A feature that records what it is handed and adds a parameter and a cookie to every authorization response. */
function addingFeature(handed: unknown[]): Feature {
  return {
    id: 'adding-test',
    session: {
      authorizationResponse: async (input) => {
        handed.push(input);
        return { parameters: { session_state: 'state.salt' }, cookies: ['browser=1'] };
      },
    },
  };
}

describe('sessionResponseExtrasOf', () => {
  it('should hand the enabled features the client, the redirect_uri and the session id of the response', async () => {
    const handed: unknown[] = [];
    enabled.features.splice(0, enabled.features.length, addingFeature(handed));

    const extras = await sessionResponseExtrasOf('session-1', { clientId: 'client-1', redirectUri: 'https://rp.example.com/cb' });

    expect(extras).toEqual({ parameters: { session_state: 'state.salt' }, cookies: ['browser=1'] });
    expect(handed).toEqual([{ clientId: 'client-1', redirectUri: 'https://rp.example.com/cb', sessionId: 'session-1' }]);
  });

  // OpenID Connect Session Management 1.0 §2: session_state is the state of a browser session; without one there is none.
  it('should add nothing and ask no feature for a response without a browser session', async () => {
    const handed: unknown[] = [];
    enabled.features.splice(0, enabled.features.length, addingFeature(handed));

    const extras = await sessionResponseExtrasOf(undefined, { clientId: 'client-1', redirectUri: 'https://rp.example.com/cb' });

    expect(extras).toEqual({ parameters: {}, cookies: [] });
    expect(handed).toEqual([]);
  });
});
