import { describe, expect, it } from 'vitest';
import { createClientResolver, registerClient } from '../../../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../../../db/memory/database.js';
import { checkMessageOrigin } from './check-message-origin.js';

/** The client resolver of a database with client-1, of redirect_uris on two origins and one of a private scheme. */
async function dependencies() {
  const db = createEmptyDatabase();
  await registerClient(db, {
    clientId: 'client-1',
    redirectUris: ['https://rp.example.com/callback', 'http://localhost:3000/cb?x=1', 'com.example.app:/callback'],
  });
  return { clientResolver: createClientResolver(db) };
}

describe('checkMessageOrigin', () => {
  // OpenID Connect Session Management 1.0 §3.2: the origin of a redirect_uri, as originOf() gives it.
  it.each([
    ['the origin of the first redirect_uri', 'https://rp.example.com'],
    ['the origin of another redirect_uri, with its port', 'http://localhost:3000'],
  ])('should accept %s', async (_name, origin) => {
    expect(await checkMessageOrigin(await dependencies(), { clientId: 'client-1', origin })).toBe(true);
  });

  it.each([
    ['another origin', { clientId: 'client-1', origin: 'https://attacker.example.net' }],
    ['the origin with a path', { clientId: 'client-1', origin: 'https://rp.example.com/callback' }],
    ['the origin with a default port written out', { clientId: 'client-1', origin: 'https://rp.example.com:443' }],
    ['the origin null of a redirect_uri of a private scheme', { clientId: 'client-1', origin: 'null' }],
    ['an unregistered client', { clientId: 'client-9', origin: 'https://rp.example.com' }],
    ['a request without client_id', { clientId: null, origin: 'https://rp.example.com' }],
    ['a request without origin', { clientId: 'client-1', origin: null }],
    ['an empty client_id', { clientId: '', origin: 'https://rp.example.com' }],
  ])('should reject %s', async (_name, input) => {
    expect(await checkMessageOrigin(await dependencies(), input)).toBe(false);
  });
});
