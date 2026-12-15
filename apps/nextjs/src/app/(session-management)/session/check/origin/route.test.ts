import { beforeAll, describe, expect, it } from 'vitest';
import { requestTo } from '../../../../../test-support/context';
import { createDatabase, registerClient } from '../../../../_oidc-provider/db';
import { GET } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file.

const CLIENT_ID = 'check-session-origin-client';

beforeAll(async () => {
  await registerClient(createDatabase(), { clientId: CLIENT_ID, redirectUris: ['https://rp.example.com/callback'] });
});

/** The GET of the origin check for the client and the origin. */
function originCheck(clientId: string, origin: string): Request {
  return requestTo(`/session/check/origin?${new URLSearchParams({ client_id: clientId, origin })}`);
}

describe('GET /session/check/origin', () => {
  // OpenID Connect Session Management 1.0 §3.2: the iframe checks the origin of the message.
  it('should answer 204 to the origin of a redirect_uri of the client, which no cache may keep', async () => {
    const response = await GET(originCheck(CLIENT_ID, 'https://rp.example.com'));

    expect(response.status).toBe(204);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('should answer 403 to an origin that is no redirect_uri of the client', async () => {
    const response = await GET(originCheck(CLIENT_ID, 'https://attacker.example.net'));

    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('should answer 403 for a client that is not registered', async () => {
    const response = await GET(originCheck('check-session-unknown-client', 'https://rp.example.com'));

    expect(response.status).toBe(403);
  });
});
