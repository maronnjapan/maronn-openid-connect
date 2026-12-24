import { describe, expect, it } from 'vitest';
import { toResponse, type EndpointResponse } from './handler.js';

describe('toResponse', () => {
  describe('Body', () => {
    it('should answer a JSON body with the status of the description', () => {
      expect(toResponse({ status: 400, body: { error: 'invalid_request' } })).toEqual({
        status: 400,
        headers: { 'Content-Type': 'application/json' },
        cookies: [],
        body: '{"error":"invalid_request"}',
      });
    });

    it('should answer a JSON body with the Content-Type of the description when it has one', () => {
      const response = toResponse({ status: 200, body: { active: true }, headers: { 'Content-Type': 'application/example+json' } });

      expect(response.headers).toEqual({ 'Content-Type': 'application/example+json' });
      expect(response.body).toBe('{"active":true}');
    });

    it('should answer a text body as it is, with the Content-Type of the description', () => {
      const response = toResponse({
        status: 200,
        text: 'header.payload.signature',
        headers: { 'Content-Type': 'application/jwt' },
      });

      expect(response.headers).toEqual({ 'Content-Type': 'application/jwt' });
      expect(response.body).toBe('header.payload.signature');
    });

    it('should answer without a body when the description has neither a body nor a text', () => {
      expect(toResponse({ status: 200 })).toEqual({ status: 200, headers: {}, cookies: [], body: null });
    });
  });

  describe('Headers', () => {
    // RFC 6265 §3: a cookie of its own per header, which must not replace the cookies the app set.
    it('should give a Set-Cookie header of the description as a cookie', () => {
      const response = toResponse({ status: 200, body: {}, headers: { 'set-cookie': 'seen=1; Path=/', 'X-Policy': 'open' } });

      expect([response.headers, response.cookies]).toEqual([{ 'Content-Type': 'application/json', 'X-Policy': 'open' }, ['seen=1; Path=/']]);
    });

    it('should put the headers of the description on the response', () => {
      const response = toResponse({
        status: 401,
        body: { error: 'invalid_client' },
        headers: { 'Cache-Control': 'no-store', 'WWW-Authenticate': 'Basic realm="token"' },
      });

      expect(response.headers).toEqual({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'WWW-Authenticate': 'Basic realm="token"',
      });
    });

    // RFC 9449 §8: the nonce a step decided goes on the success response.
    it('should put the headers the steps decided on a success response', () => {
      const response = toResponse({ status: 200, body: { access_token: 'at' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers['DPoP-Nonce']).toBe('nonce-1');
    });

    // RFC 9449 §8: … and on an error response.
    it('should put the headers the steps decided on an error response', () => {
      const response = toResponse({ status: 400, body: { error: 'use_dpop_nonce' } }, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.status).toBe(400);
      expect(response.headers['DPoP-Nonce']).toBe('nonce-1');
    });

    it('should put the headers the steps decided on a response a step answered on the way', () => {
      // A dispatch step answers with its own description; the handler sends it with the same step headers.
      const dispatched: EndpointResponse = { status: 200, body: { access_token: 'at', token_type: 'DPoP' }, headers: { 'Cache-Control': 'no-store' } };

      const response = toResponse(dispatched, { 'DPoP-Nonce': 'nonce-1' });

      expect(response.headers['DPoP-Nonce']).toBe('nonce-1');
      expect(response.headers['Cache-Control']).toBe('no-store');
    });

    it('should let a header of the description replace a header the steps decided under the same name', () => {
      const response = toResponse(
        { status: 200, body: {}, headers: { 'DPoP-Nonce': 'from-response' } },
        { 'DPoP-Nonce': 'from-step' },
      );

      expect(response.headers['DPoP-Nonce']).toBe('from-response');
    });
  });
});
