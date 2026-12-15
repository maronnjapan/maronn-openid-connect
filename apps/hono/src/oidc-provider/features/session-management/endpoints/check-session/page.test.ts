import { describe, expect, it } from 'vitest';
import { mountPage } from '../../../../../test-support/browser-flows.js';
import { requestTo } from '../../../../../test-support/context.js';
import { registerClient } from '../../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { CHECK_SESSION_PAGE_HTML } from '../../check-session-iframe.js';
import { checkSessionPage } from './page.js';

/** The check_session_iframe routes on a database with client-1, of a redirect_uri on https://rp.example.com. */
async function checkSessionApp() {
  const db = createEmptyDatabase();
  await registerClient(db, { clientId: 'client-1', redirectUris: ['https://rp.example.com/callback'] });
  return mountPage('/session/check', checkSessionPage, { db });
}

/** The GET of the origin check for the client and the origin. */
function originCheck(clientId: string, origin: string): Request {
  return requestTo(`/session/check/origin?${new URLSearchParams({ client_id: clientId, origin })}`);
}

describe('checkSessionPage', () => {
  // OpenID Connect Session Management 1.0 §3.2: the RP embeds the page in a hidden iframe.
  it('should answer the page of the check_session_iframe, which any site may frame and no cache may keep', async () => {
    const app = await checkSessionApp();

    const response = await app.request(requestTo('/session/check'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Frame-Options')).toBeNull();
    expect(response.headers.get('Content-Security-Policy')).toBeNull();
    expect(await response.text()).toBe(CHECK_SESSION_PAGE_HTML);
  });

  // OpenID Connect Session Management 1.0 §3.2: the iframe checks the origin of the message.
  it('should answer 204 to the origin of a redirect_uri of the client', async () => {
    const app = await checkSessionApp();

    const response = await app.request(originCheck('client-1', 'https://rp.example.com'));

    expect(response.status).toBe(204);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe('');
  });

  it('should answer 403 to an origin that is no redirect_uri of the client', async () => {
    const app = await checkSessionApp();

    const response = await app.request(originCheck('client-1', 'https://attacker.example.net'));

    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('should answer 403 for a client that is not registered', async () => {
    const app = await checkSessionApp();

    const response = await app.request(originCheck('client-9', 'https://rp.example.com'));

    expect(response.status).toBe(403);
  });
});
