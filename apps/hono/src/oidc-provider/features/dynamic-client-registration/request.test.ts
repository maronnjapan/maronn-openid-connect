import { describe, expect, it, vi } from 'vitest';
import { providerRequestTo } from '../../../test-support/context.js';
import type { ProviderRequest } from '../../http.js';
import { registrationRequestBodyOf, registrationRequestHeadersOf } from './request.js';

const BODY = '{"redirect_uris":["https://rp.example.com/callback"]}';

/** A POST to the registration endpoint with the headers and BODY as its body. */
function registrationRequest(headers: Record<string, string>): ProviderRequest {
  return providerRequestTo('/register', { method: 'POST', headers, body: BODY });
}

describe('registrationRequestHeadersOf', () => {
  it('should return the Authorization, Content-Type and Content-Length header values', () => {
    const request = registrationRequest({
      Authorization: 'Bearer ticket-1',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(BODY.length),
    });

    expect(registrationRequestHeadersOf(request)).toEqual({
      authorization: 'Bearer ticket-1',
      contentType: 'application/json; charset=utf-8',
      contentLength: String(BODY.length),
    });
  });

  it('should return null for a header the request does not carry', () => {
    const request = providerRequestTo('/register', { method: 'POST' });

    expect(registrationRequestHeadersOf(request)).toEqual({ authorization: null, contentType: null, contentLength: null });
  });

  // The handler reads the body only after the step that checks the headers let the request through.
  it('should not read the body', () => {
    const request = registrationRequest({ 'Content-Type': 'application/json' });

    const readBody = vi.spyOn(request, 'readBody');

    registrationRequestHeadersOf(request);

    expect(readBody).not.toHaveBeenCalled();
  });
});

describe('registrationRequestBodyOf', () => {
  it('should return the body as text, unparsed', async () => {
    const request = registrationRequest({ 'Content-Type': 'application/json' });

    expect(await registrationRequestBodyOf(request)).toBe(BODY);
  });

  it('should return an empty string for a request without a body', async () => {
    const request = providerRequestTo('/register', { method: 'POST' });

    expect(await registrationRequestBodyOf(request)).toBe('');
  });

  it('should return null when the body cannot be read', async () => {
    const request = registrationRequest({ 'Content-Type': 'application/json' });
    // A body that was already consumed cannot be read a second time.
    await request.readBody();

    expect(await registrationRequestBodyOf(request)).toBeNull();
  });
});
