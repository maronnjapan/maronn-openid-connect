import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listen, providerOptions, type LocalServer } from '../test-support/web.js';
import { createEmptyDatabase } from './db/memory/database.js';
import { applyOidc } from './hono.js';

let server: LocalServer;

beforeAll(async () => {
  const app = new Hono();
  applyOidc(app, await providerOptions(createEmptyDatabase()));
  server = await listen(getRequestListener(app.fetch));
});
afterAll(() => server.close());

describe('applyOidc on @hono/node-server', () => {
  // RFC 9110 §8.6: a server that knows the length of the content sends it.
  it.each(['/.well-known/jwks.json', '/ciba', '/userinfo'])('should answer %s with a Content-Length, not in chunks', async (path) => {
    const response = await fetch(server.url + path);
    const body = new Uint8Array(await response.arrayBuffer());

    expect(response.headers.get('Content-Length')).toBe(String(body.byteLength));
    expect(response.headers.get('Transfer-Encoding')).toBeNull();
  });
});
