import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, requestTo } from '../../test-support/context.js';
import { createProviderEdge } from '../app.js';
import type { EndpointInput, ProviderRoute } from './handler.js';
import { serveRoute } from './serve.js';

const RP_ORIGIN = 'https://rp.example.com';

/** serveRoute() on a route of the test, with what it called. */
async function served(
  route: Partial<ProviderRoute>,
  request: Request,
  options: { input?: 'unavailable'; corsOrigins?: string | string[] } = {},
) {
  const { deps } = await providerDependencies();
  const input: EndpointInput = { request, deps, edge: createProviderEdge({}) };
  const inputOf = vi.fn(async () => (options.input === 'unavailable' ? undefined : input));
  const response = await serveRoute({ path: '/endpoint', handlers: {}, ...route }, request, {
    corsOrigins: options.corsOrigins ?? '*',
    inputOf,
  });
  return { response, input, inputOf };
}

function requestWith(method: string, headers: Record<string, string> = {}): Request {
  return requestTo('/endpoint', { method, headers: { Origin: RP_ORIGIN, ...headers } });
}

describe('serveRoute', () => {
  describe('The handler of the method', () => {
    it('should answer with the handler of the method, called with the input', async () => {
      const GET = vi.fn(() => new Response('from GET'));
      const POST = vi.fn(() => Response.json({ from: 'POST' }, { status: 201, headers: { 'Cache-Control': 'no-store' } }));

      const { response, input } = await served({ handlers: { GET, POST } }, requestWith('POST'));

      expect(response.status).toBe(201);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({ from: 'POST' });
      expect(POST.mock.calls).toEqual([[input]]);
      expect(GET).not.toHaveBeenCalled();
    });

    it('should let an error the handler throws through', async () => {
      const POST = () => {
        throw new Error('database is down');
      };

      await expect(served({ handlers: { POST }, cors: 'protected' }, requestWith('POST'))).rejects.toThrow('database is down');
    });
  });

  // RFC 9110 §9.1: GET and HEAD are the methods a general-purpose server must support;
  // §9.3.2: HEAD answers with the header fields of GET and no content.
  describe('HEAD', () => {
    it('should answer HEAD with the status and the headers of GET, without the body', async () => {
      const GET = () => new Response('document', { status: 203, headers: { 'Cache-Control': 'public' } });

      const { response } = await served({ handlers: { GET } }, requestWith('HEAD'));

      expect(response.status).toBe(203);
      expect(response.headers.get('Cache-Control')).toBe('public');
      expect(await response.text()).toBe('');
    });

    it('should answer 405 to HEAD on a path without GET', async () => {
      const { response } = await served({ handlers: { POST: () => new Response() } }, requestWith('HEAD'));

      expect(response.status).toBe(405);
    });
  });

  // RFC 9110 §15.5.6: 405 carries the Allow header of the target resource.
  describe('A method the path does not accept', () => {
    it('should answer 405 with the methods of the path in Allow, before the input is built', async () => {
      const handlers = { GET: () => new Response(), POST: () => new Response() };

      const { response, inputOf } = await served({ handlers }, requestWith('DELETE'));

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, POST');
      expect(inputOf).not.toHaveBeenCalled();
    });

    // A screen is no target of a cross-origin call, so its preflight is refused.
    it('should answer 405 without CORS headers to a preflight on a route without cors', async () => {
      const { response } = await served({ handlers: { POST: () => new Response() } }, requestWith('OPTIONS'));

      expect(response.status).toBe(405);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(response.headers.get('Vary')).toBeNull();
    });
  });

  describe('Signing keys', () => {
    it('should answer 503 server_error without running the handler when there is no input', async () => {
      const POST = vi.fn(() => new Response());

      const { response } = await served({ handlers: { POST } }, requestWith('POST'), { input: 'unavailable' });

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
      expect(POST).not.toHaveBeenCalled();
    });
  });

  // OAuth 2.1 §4.2: a browser-based client reads the answer only with the CORS headers on it.
  describe('CORS', () => {
    // Fetch Standard §3.2 (CORS-preflight request) / RFC 9110 §15.3.5.
    it('should answer the preflight with 204 and the CORS headers without running the handler', async () => {
      const POST = vi.fn(() => new Response());

      const { response, inputOf } = await served({ handlers: { POST }, cors: 'protected' }, requestWith('OPTIONS'), {
        corsOrigins: [RP_ORIGIN],
      });

      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(RP_ORIGIN);
      expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST,GET,OPTIONS');
      expect(response.headers.get('Vary')).toBe('Origin');
      expect(inputOf).not.toHaveBeenCalled();
      expect(POST).not.toHaveBeenCalled();
    });

    it('should answer the preflight of an origin not on the list with 204 and no Access-Control-Allow-Origin', async () => {
      const { response } = await served(
        { handlers: { POST: () => new Response() }, cors: 'protected' },
        requestWith('OPTIONS', { Origin: 'https://evil.example.com' }),
        { corsOrigins: [RP_ORIGIN] },
      );

      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });

    it('should add the CORS headers to the answer of the handler and keep its own', async () => {
      const POST = () => {
        const response = Response.json({ error: 'use_dpop_nonce' }, { status: 400, headers: { 'DPoP-Nonce': 'nonce-1' } });
        response.headers.append('Set-Cookie', 'a=1');
        response.headers.append('Set-Cookie', 'b=2');
        return response;
      };

      const { response } = await served({ handlers: { POST }, cors: 'protected' }, requestWith('POST'));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'use_dpop_nonce' });
      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
      expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate,DPoP-Nonce');
    });

    it('should add the CORS headers to a 405 and to a 503 too', async () => {
      const route: Partial<ProviderRoute> = { handlers: { POST: () => new Response() }, cors: 'protected' };

      const refused = await served(route, requestWith('GET'));
      const unavailable = await served(route, requestWith('POST'), { input: 'unavailable' });

      expect(refused.response.status).toBe(405);
      expect(refused.response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(unavailable.response.status).toBe(503);
      expect(unavailable.response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });
  });
});
