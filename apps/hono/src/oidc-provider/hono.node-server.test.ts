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
  // Without its own global Request, the request of @hono/node-server is no Request the constructor of Node.js takes.
  server = await listen(getRequestListener(app.fetch, { overrideGlobalObjects: false }));
});
afterAll(() => server.close());

describe('applyOidc on @hono/node-server', () => {
  // RFC 9110 §8.6: a server that knows the length of the content sends it.
  it.each(['/.well-known/jwks.json', '/device', '/userinfo'])('should answer %s with a Content-Length, not in chunks', async (path) => {
    const response = await fetch(server.url + path);
    const body = new Uint8Array(await response.arrayBuffer());

    expect(response.headers.get('Content-Length')).toBe(String(body.byteLength));
    expect(response.headers.get('Transfer-Encoding')).toBeNull();
  });

  // RFC 9110 §9.3.2
  it('should answer HEAD with the status and the headers of GET', async () => {
    const [head, get] = await Promise.all(['HEAD', 'GET'].map((method) => fetch(`${server.url}/.well-known/jwks.json`, { method })));

    expect(head!.status).toBe(200);
    expect(head!.headers.get('Content-Type')).toBe(get!.headers.get('Content-Type'));
    expect(head!.headers.get('Cache-Control')).toBe(get!.headers.get('Cache-Control'));
    expect(await head!.text()).toBe('');
  });
});
