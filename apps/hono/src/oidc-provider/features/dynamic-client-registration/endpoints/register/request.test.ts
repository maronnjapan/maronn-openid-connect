import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../../../test-support/context.js';
import { initialAccessTokenOf, registrationBodyOf, registrationHeadersOf } from './request.js';

const BODY = '{"redirect_uris":["https://rp.example.com/callback"]}';

/** POST /register with the JSON body and the headers. */
function registrationRequest(headers: Record<string, string> = {}): Request {
  return requestTo('/register', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: BODY });
}

describe('initialAccessTokenOf', () => {
  it('should return the Authorization header as it was sent', () => {
    expect(initialAccessTokenOf(registrationRequest({ Authorization: 'Bearer ticket-1' }))).toEqual({ authorization: 'Bearer ticket-1' });
  });

  it('should return null when the request has no Authorization header', () => {
    expect(initialAccessTokenOf(registrationRequest())).toEqual({ authorization: null });
  });
});

describe('registrationHeadersOf', () => {
  it('should return the Content-Type and Content-Length headers as they were sent', () => {
    expect(registrationHeadersOf(registrationRequest({ 'Content-Length': String(BODY.length) }))).toEqual({
      contentType: 'application/json',
      contentLength: String(BODY.length),
    });
  });

  it('should return null for a header the request does not have', () => {
    const request = registrationRequest();
    request.headers.delete('Content-Type');

    expect(registrationHeadersOf(request)).toEqual({ contentType: null, contentLength: null });
  });

  // The headers are checked before the body is read: reading them leaves the body to the parse-request step.
  it('should leave the body unread', () => {
    const request = registrationRequest();

    registrationHeadersOf(request);
    initialAccessTokenOf(request);

    expect(request.bodyUsed).toBe(false);
  });
});

describe('registrationBodyOf', () => {
  it('should return the body as it was sent', async () => {
    await expect(registrationBodyOf(registrationRequest())).resolves.toEqual({ body: BODY });
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = registrationRequest();
    await request.text();

    await expect(registrationBodyOf(request)).resolves.toEqual({ body: null });
  });
});
