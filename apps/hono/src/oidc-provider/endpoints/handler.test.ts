import { describe, expect, it } from 'vitest';
import { toResponse, type EndpointResponse } from './handler.js';

describe('toResponse', () => {
  describe('Body', () => {
    it('should answer a JSON body with the status of the description', async () => {
      const response = toResponse({ status: 400, body: { error: 'invalid_request' } });

      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(await response.json()).toEqual({ error: 'invalid_request' });
    });

    it('should answer a text body as it is, with the Content-Type of the description', async () => {
      const response = toResponse({
        status: 200,
        text: 'header.payload.signature',
        headers: { 'Content-Type': 'application/jwt' },
      });

      expect(response.headers.get('Content-Type')).toBe('application/jwt');
      expect(await response.text()).toBe('header.payload.signature');
    });

    it('should answer without a body when the description has neither a body nor a text', async () => {
      const response = toResponse({ status: 200 });

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('');
    });
  });

  describe('Headers', () => {
    it('should put the headers of the description on the response', async () => {
      const response = toResponse({
        status: 401,
        body: { error: 'invalid_client' },
        headers: { 'Cache-Control': 'no-store', 'WWW-Authenticate': 'Basic realm="token"' },
      });

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="token"');
    });

    // RFC 9449 §8: the nonce a step decided goes on the success response.
    it('should put the headers the steps decided on a success response', async () => {
      const response = toResponse({ status: 200, body: { access_token: 'at' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    });

    // RFC 9449 §8: … and on an error response.
    it('should put the headers the steps decided on an error response', async () => {
      const response = toResponse({ status: 400, body: { error: 'use_dpop_nonce' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.status).toBe(400);
      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    });

    it('should put the headers the steps decided on a response a step answered on the way', async () => {
      // A dispatch step answers with its own description; the handler sends it with the same step headers.
      const dispatched: EndpointResponse = { status: 200, body: { access_token: 'at', token_type: 'DPoP' }, headers: { 'Cache-Control': 'no-store' } };

      const response = toResponse(dispatched, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('should let a header of the description replace a header the steps decided under the same name', async () => {
      const response = toResponse(
        { status: 200, body: {}, headers: { 'DPoP-Nonce': 'from-response' } },
        { 'DPoP-Nonce': 'from-step' },
      );

      expect(response.headers.get('DPoP-Nonce')).toBe('from-response');
    });
  });
});
