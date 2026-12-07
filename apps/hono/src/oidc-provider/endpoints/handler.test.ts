import { Context, Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { requestTo, TEST_ISSUER, testProvider } from '../../test-support/context.js';
import { WebRouter } from '../../web/web-router.js';
import { setRequestContext, type OidcProviderOptions } from '../app.js';
import { createCorsMiddleware } from '../cors.js';
import { dependenciesOf, edgeOf, sendResponse, type EndpointResponse, type ResponseHeaders } from './handler.js';

const CORS = {
  origins: ['https://rp.example.com'],
  allowMethods: ['POST'],
  allowHeaders: ['Content-Type'],
  maxAge: 600,
};

/**
 * A context of a request to the test issuer, set up by setRequestContext()
 * with the options of the tests under those passed in.
 */
async function setUpContext(options: Partial<OidcProviderOptions> = {}): Promise<Context> {
  const c = new Context(requestTo('/'));
  const failure = await setRequestContext(c, (await testProvider({ options })).options);
  if (failure) throw new Error(`setRequestContext failed with ${failure.status}`);
  return c;
}

/** A Hono app that answers POST / with the response, through the CORS middleware of the provider. */
function honoAppAnswering(response: EndpointResponse, responseHeaders?: ResponseHeaders): Hono {
  const app = new Hono();
  app.use('*', createCorsMiddleware(CORS));
  app.post('/', (c) => sendResponse(c, response, responseHeaders));
  return app;
}

/** The WebRouter of the Express and Fastify output, answering POST / with the response the same way. */
function webRouterAnswering(response: EndpointResponse, responseHeaders?: ResponseHeaders): WebRouter {
  const router = new WebRouter();
  router.use('*', createCorsMiddleware(CORS));
  router.post('/', (c) => sendResponse(c, response, responseHeaders));
  return router;
}

const fromRp = { method: 'POST', headers: { Origin: 'https://rp.example.com' } };

describe('sendResponse', () => {
  describe.each([
    ['Hono', honoAppAnswering],
    ['the WebRouter', webRouterAnswering],
  ])('on %s', (_name, answering) => {
    it('should answer a JSON body with the status and the headers of the response', async () => {
      const app = answering({ status: 400, body: { error: 'invalid_request' }, headers: { 'Cache-Control': 'no-store' } });

      const response = await app.request(`${TEST_ISSUER}/`, fromRp);

      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toMatch(/^application\/json/);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'invalid_request' });
    });

    // OIDC Core 1.0 §5.3.2: a signed UserInfo response is the JWT itself.
    it('should answer a text body as it is, with the Content-Type of the response', async () => {
      const app = answering({ status: 200, text: 'header.payload.signature', headers: { 'Content-Type': 'application/jwt' } });

      const response = await app.request(`${TEST_ISSUER}/`, fromRp);

      expect(response.headers.get('Content-Type')).toBe('application/jwt');
      expect(await response.text()).toBe('header.payload.signature');
    });

    it('should answer without a body when the response has none', async () => {
      const app = answering({ status: 302, headers: { Location: 'https://rp.example.com/cb' } });

      const response = await app.request(`${TEST_ISSUER}/`, fromRp);

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://rp.example.com/cb');
      expect(await response.text()).toBe('');
    });

    // RFC 9449 §8: a step puts the DPoP-Nonce on whatever response the request gets.
    it('should put the response headers of the handler over those of the response, whatever their case', async () => {
      const app = answering(
        { status: 400, body: { error: 'use_dpop_nonce' }, headers: { 'dpop-nonce': 'from-the-response' } },
        { 'DPoP-Nonce': 'from-the-handler' },
      );

      const response = await app.request(`${TEST_ISSUER}/`, fromRp);

      expect(response.headers.get('DPoP-Nonce')).toBe('from-the-handler');
    });

    // The CORS middleware of cors.ts sets its headers with c.header() before next().
    it('should keep the CORS headers the middleware set before the handler', async () => {
      const app = answering({ status: 200, body: { ok: true } }, { 'DPoP-Nonce': 'nonce-1' });

      const response = await app.request(`${TEST_ISSUER}/`, fromRp);

      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://rp.example.com');
      expect(response.headers.get('Vary')).toBe('Origin');
      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    });
  });
});

describe('dependenciesOf', () => {
  it('should return the dependencies setRequestContext() assembled for the request', async () => {
    const c = await setUpContext();

    const deps = dependenciesOf(c);

    expect(deps).toBe(c.get('provider'));
    expect(deps.config.issuer).toBe(TEST_ISSUER);
  });

  it('should throw when the request did not go through setRequestContext()', () => {
    expect(() => dependenciesOf(new Context(requestTo('/')))).toThrow(/setRequestContext\(\)/);
  });
});

describe('edgeOf', () => {
  it('should return the edge setRequestContext() put in for the request', async () => {
    const customSessionRequestInputOf = vi.fn((_request: Request) => ({}));
    const c = await setUpContext({ customSessionRequestInputOf });

    const edge = edgeOf(c);

    expect(edge).toBe(c.get('providerEdge'));
    expect(edge.customSessionRequestInputOf).toBe(customSessionRequestInputOf);
  });

  it('should throw when the request did not go through setRequestContext()', () => {
    expect(() => edgeOf(new Context(requestTo('/')))).toThrow(
      'The provider edge is not set: run setRequestContext() of app.ts before the endpoint',
    );
  });
});
