import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../test-support/context.js';
import { createProviderEdge } from '../app.js';
import { toResponse, type EndpointInput, type ProviderRequest, type ProviderRoute } from './handler.js';
import { serveRoute } from './serve.js';

const RP_ORIGIN = 'https://rp.example.com';

/** serveRoute() on a route of the test, with what it called. */
async function served(
  route: Partial<ProviderRoute>,
  request: ProviderRequest,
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

function requestWith(method: string, headers: Record<string, string> = {}): ProviderRequest {
  return providerRequestTo('/endpoint', { method, headers: { Origin: RP_ORIGIN, ...headers } });
}

describe('serveRoute', () => {
  describe('The handler of the method', () => {
    it('should answer with the handler of the method, called with the input', async () => {
      const GET = vi.fn(() => toResponse({ status: 200, text: 'from GET' }));
      const POST = vi.fn(() => toResponse({ status: 201, body: { from: 'POST' }, headers: { 'Cache-Control': 'no-store' } }));

      const { response, input } = await served({ handlers: { GET, POST } }, requestWith('POST'));

      expect(response.status).toBe(201);
      expect(response.headers['Cache-Control']).toBe('no-store');
      expect(JSON.parse(response.body!)).toEqual({ from: 'POST' });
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
      const GET = () => toResponse({ status: 203, text: 'document', headers: { 'Cache-Control': 'public' } });

      const { response } = await served({ handlers: { GET } }, requestWith('HEAD'));

      expect(response.status).toBe(203);
      expect(response.headers['Cache-Control']).toBe('public');
      expect(response.body).toBeNull();
    });

    it('should answer 405 to HEAD on a path without GET', async () => {
      const { response } = await served({ handlers: { POST: () => toResponse({ status: 200 }) } }, requestWith('HEAD'));

      expect(response.status).toBe(405);
    });
  });

  // RFC 9110 §15.5.6: 405 carries the Allow header of the target resource.
  describe('A method the path does not accept', () => {
    it('should answer 405 with the methods of the path in Allow, before the input is built', async () => {
      const handlers = { GET: () => toResponse({ status: 200 }), POST: () => toResponse({ status: 200 }) };

      const { response, inputOf } = await served({ handlers }, requestWith('DELETE'));

      expect(response.status).toBe(405);
      expect(response.headers.Allow).toBe('GET, POST');
      expect(inputOf).not.toHaveBeenCalled();
    });

    // A screen is no target of a cross-origin call, so its preflight is refused.
    it('should answer 405 without CORS headers to a preflight on a route without cors', async () => {
      const { response } = await served({ handlers: { POST: () => toResponse({ status: 200 }) } }, requestWith('OPTIONS'));

      expect(response.status).toBe(405);
      expect(response.headers['Access-Control-Allow-Origin']).toBeUndefined();
      expect(response.headers.Vary).toBeUndefined();
    });
  });

  describe('Signing keys', () => {
    it('should answer 503 server_error without running the handler when there is no input', async () => {
      const POST = vi.fn(() => toResponse({ status: 200 }));

      const { response } = await served({ handlers: { POST } }, requestWith('POST'), { input: 'unavailable' });

      expect(response.status).toBe(503);
      expect(JSON.parse(response.body!)).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
      expect(POST).not.toHaveBeenCalled();
    });
  });

  // OAuth 2.1 §4.2: a browser-based client reads the answer only with the CORS headers on it.
  describe('CORS', () => {
    // Fetch Standard §3.2 (CORS-preflight request) / RFC 9110 §15.3.5.
    it('should answer the preflight with 204 and the CORS headers without running the handler', async () => {
      const POST = vi.fn(() => toResponse({ status: 200 }));

      const { response, inputOf } = await served({ handlers: { POST }, cors: 'protected' }, requestWith('OPTIONS'), {
        corsOrigins: [RP_ORIGIN],
      });

      expect(response.status).toBe(204);
      expect(response.body).toBeNull();
      expect(response.headers['Access-Control-Allow-Origin']).toBe(RP_ORIGIN);
      expect(response.headers['Access-Control-Allow-Methods']).toBe('POST,GET,OPTIONS');
      expect(response.headers.Vary).toBe('Origin');
      expect(inputOf).not.toHaveBeenCalled();
      expect(POST).not.toHaveBeenCalled();
    });

    it('should answer the preflight of an origin not on the list with 204 and no Access-Control-Allow-Origin', async () => {
      const { response } = await served(
        { handlers: { POST: () => toResponse({ status: 200 }) }, cors: 'protected' },
        requestWith('OPTIONS', { Origin: 'https://evil.example.com' }),
        { corsOrigins: [RP_ORIGIN] },
      );

      expect(response.status).toBe(204);
      expect(response.headers['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('should add the CORS headers to the answer of the handler and keep its own', async () => {
      const POST = () => ({
        ...toResponse({ status: 400, body: { error: 'use_dpop_nonce' }, headers: { 'DPoP-Nonce': 'nonce-1' } }),
        cookies: ['a=1', 'b=2'],
      });

      const { response } = await served({ handlers: { POST }, cors: 'protected' }, requestWith('POST'));

      expect(response.status).toBe(400);
      expect(JSON.parse(response.body!)).toEqual({ error: 'use_dpop_nonce' });
      expect(response.headers['DPoP-Nonce']).toBe('nonce-1');
      expect(response.cookies).toEqual(['a=1', 'b=2']);
      expect(response.headers['Access-Control-Allow-Origin']).toBe('*');
      expect(response.headers['Access-Control-Expose-Headers']).toBe('WWW-Authenticate,DPoP-Nonce');
    });

    it('should add the CORS headers to a 405 and to a 503 too', async () => {
      const route: Partial<ProviderRoute> = { handlers: { POST: () => toResponse({ status: 200 }) }, cors: 'protected' };

      const refused = await served(route, requestWith('GET'));
      const unavailable = await served(route, requestWith('POST'), { input: 'unavailable' });

      expect(refused.response.status).toBe(405);
      expect(refused.response.headers['Access-Control-Allow-Origin']).toBe('*');
      expect(unavailable.response.status).toBe(503);
      expect(unavailable.response.headers['Access-Control-Allow-Origin']).toBe('*');
    });
  });
});
