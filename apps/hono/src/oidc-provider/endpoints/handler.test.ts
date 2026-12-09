import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { contextOf, providerDependencies, requestTo } from '../../test-support/context.js';
import { createCorsMiddleware } from '../cors.js';
import {
  PROVIDER_DEPENDENCIES_KEY,
  PROVIDER_EDGE_KEY,
  dependenciesOf,
  edgeOf,
  sendResponse,
  type EndpointResponse,
  type ProviderEdge,
  type ResponseHeaders,
} from './handler.js';

/** An app whose only route answers with the given description and step headers, behind the CORS middleware. */
function appAnswering(response: EndpointResponse, responseHeaders?: ResponseHeaders): Hono {
  const app = new Hono();
  app.use(
    '/endpoint',
    createCorsMiddleware({
      origins: ['https://client.example.com'],
      allowMethods: ['POST', 'OPTIONS'],
      allowHeaders: ['Authorization', 'DPoP'],
      exposeHeaders: ['DPoP-Nonce'],
      maxAge: 600,
    }),
  );
  app.post('/endpoint', (c) => sendResponse(c, response, responseHeaders));
  return app;
}

/** The answer of that app to a POST from the allowed origin. */
function answerOf(response: EndpointResponse, responseHeaders?: ResponseHeaders): Promise<Response> {
  return Promise.resolve(
    appAnswering(response, responseHeaders).request(
      requestTo('/endpoint', { method: 'POST', headers: { Origin: 'https://client.example.com' } }),
    ),
  );
}

describe('dependenciesOf', () => {
  it('should return the dependencies setRequestContext() put into the request context', async () => {
    const { deps } = await providerDependencies();
    const c = contextOf(undefined, { [PROVIDER_DEPENDENCIES_KEY]: deps });

    expect(dependenciesOf(c)).toBe(deps);
  });
});

describe('edgeOf', () => {
  it('should return the edge setRequestContext() put into the request context', () => {
    const edge: ProviderEdge = { customSessionRequestInputOf: () => ({}) };
    const c = contextOf(undefined, { [PROVIDER_EDGE_KEY]: edge });

    expect(edgeOf(c)).toBe(edge);
  });
});

describe('sendResponse', () => {
  describe('Body', () => {
    it('should answer a JSON body with the status of the description', async () => {
      const response = await answerOf({ status: 400, body: { error: 'invalid_request' } });

      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(await response.json()).toEqual({ error: 'invalid_request' });
    });

    it('should answer a text body as it is, with the Content-Type of the description', async () => {
      const response = await answerOf({
        status: 200,
        text: 'header.payload.signature',
        headers: { 'Content-Type': 'application/jwt' },
      });

      expect(response.headers.get('Content-Type')).toBe('application/jwt');
      expect(await response.text()).toBe('header.payload.signature');
    });

    it('should answer without a body when the description has neither a body nor a text', async () => {
      const response = await answerOf({ status: 200 });

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('');
    });
  });

  describe('Headers', () => {
    it('should put the headers of the description on the response', async () => {
      const response = await answerOf({
        status: 401,
        body: { error: 'invalid_client' },
        headers: { 'Cache-Control': 'no-store', 'WWW-Authenticate': 'Basic realm="token"' },
      });

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="token"');
    });

    // RFC 9449 §8: the nonce a step decided goes on the success response.
    it('should put the headers the steps decided on a success response', async () => {
      const response = await answerOf({ status: 200, body: { access_token: 'at' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    });

    // RFC 9449 §8: … and on an error response.
    it('should put the headers the steps decided on an error response', async () => {
      const response = await answerOf({ status: 400, body: { error: 'use_dpop_nonce' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.status).toBe(400);
      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    });

    it('should put the headers the steps decided on a response a step answered on the way', async () => {
      // A dispatch step answers with its own description; the handler sends it with the same step headers.
      const dispatched: EndpointResponse = { status: 200, body: { access_token: 'at', token_type: 'DPoP' }, headers: { 'Cache-Control': 'no-store' } };

      const response = await answerOf(dispatched, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('should let a header of the description replace a header the steps decided under the same name', async () => {
      const response = await answerOf(
        { status: 200, body: {}, headers: { 'DPoP-Nonce': 'from-response' } },
        { 'DPoP-Nonce': 'from-step' },
      );

      expect(response.headers.get('DPoP-Nonce')).toBe('from-response');
    });
  });

  // OAuth 2.1 §4.2: the headers the CORS middleware set with c.header() stay on every response.
  describe('CORS', () => {
    it('should keep the CORS headers of the middleware on a success response', async () => {
      const response = await answerOf({ status: 200, body: { access_token: 'at' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://client.example.com');
      expect(response.headers.get('Access-Control-Expose-Headers')).toBe('DPoP-Nonce');
      expect(response.headers.get('Vary')).toBe('Origin');
    });

    it('should keep the CORS headers of the middleware on an error response', async () => {
      const response = await answerOf({ status: 400, body: { error: 'invalid_request' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://client.example.com');
      expect(response.headers.get('Access-Control-Expose-Headers')).toBe('DPoP-Nonce');
    });

    it('should keep the CORS headers of the middleware on a text response and on a response without a body', async () => {
      const text = await answerOf({ status: 200, text: 'jwt', headers: { 'Content-Type': 'application/jwt' } });
      const empty = await answerOf({ status: 200 });

      expect(text.headers.get('Access-Control-Allow-Origin')).toBe('https://client.example.com');
      expect(empty.headers.get('Access-Control-Allow-Origin')).toBe('https://client.example.com');
    });
  });
});
