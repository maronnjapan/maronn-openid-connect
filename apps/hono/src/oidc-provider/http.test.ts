import { describe, expect, it, vi } from 'vitest';
import { providerRequestTo } from '../test-support/context.js';
import type { ProviderEdge } from './edge.js';
import { formFieldOf, formOf, sessionRequestInputOf, type ProviderRequest } from './http.js';

const FORM = 'application/x-www-form-urlencoded';

/** The edge of an app that added nothing to SessionRequestInput. */
const EDGE: ProviderEdge = { customSessionRequestInputOf: () => ({}) };

/** The fields formOf() reads from a POST with this body and Content-Type. */
async function fieldsOf(body: string, contentType: string): Promise<Array<[string, string]>> {
  return [...(await formOf(providerRequestTo('/form', { method: 'POST', headers: { 'Content-Type': contentType }, body })))];
}

describe('formOf', () => {
  // WHATWG URL Standard §5.1: '+' is a space and %XX a byte of UTF-8.
  it('should return the decoded fields in the order of the body, a repeated one as often as it was sent', async () => {
    expect(await fieldsOf('name=a%2Bb+c&name=%E3%81%82&empty=', FORM)).toEqual([
      ['name', 'a+b c'],
      ['name', 'あ'],
      ['empty', ''],
    ]);
  });

  // RFC 9110 §8.3.1: the media type is case-insensitive and parameters can follow it.
  it.each([`${FORM}; charset=UTF-8`, 'Application/X-WWW-Form-URLEncoded', `${FORM} ;charset=utf-8`])(
    'should read a body of the Content-Type %s',
    async (contentType) => {
      expect(await fieldsOf('a=1', contentType)).toEqual([['a', '1']]);
    },
  );

  it('should return no fields, without reading the body, for a request without a Content-Type', async () => {
    const readBody = vi.fn(async () => 'a=1');

    expect([...(await formOf({ method: 'POST', query: '', headers: {}, readBody }))]).toEqual([]);
    expect(readBody).not.toHaveBeenCalled();
  });

  it.each(['application/json', 'text/plain', 'multipart/form-data; boundary=b'])(
    'should return no fields, without reading the body, for the Content-Type %s',
    async (contentType) => {
      const readBody = vi.fn(async () => 'a=1');

      expect([...(await formOf({ method: 'POST', query: '', headers: { 'content-type': contentType }, readBody }))]).toEqual([]);
      expect(readBody).not.toHaveBeenCalled();
    },
  );

  it('should return no fields when the body cannot be read', async () => {
    const readBody = async () => {
      throw new Error('aborted');
    };

    expect([...(await formOf({ method: 'POST', query: '', headers: { 'content-type': FORM }, readBody }))]).toEqual([]);
  });
});

describe('formFieldOf', () => {
  it('should return the last value of a field, and an empty string for one that was not sent', () => {
    const form = new URLSearchParams('a=1&a=2');

    expect([formFieldOf(form, 'a'), formFieldOf(form, 'b')]).toEqual(['2', '']);
  });
});

describe('sessionRequestInputOf', () => {
  it('should return the Cookie header of the request', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1; other=1' } });

    expect(sessionRequestInputOf(request, EDGE)).toEqual({ cookie: 'session_id=sid-1; other=1' });
  });

  it('should return null for a request without a Cookie header', () => {
    expect(sessionRequestInputOf(providerRequestTo('/authorize'), EDGE)).toEqual({ cookie: null });
  });

  // An app that added a member to SessionRequestInput takes it out of the request with customSessionRequestInputOf.
  it('should add the values the edge takes out of the request', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1', 'X-Device-Id': 'device-1' } });
    const edge = {
      customSessionRequestInputOf: (received: ProviderRequest) => ({ deviceId: received.headers['x-device-id'] }),
    } as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1', deviceId: 'device-1' });
  });

  it('should keep the Cookie header of the request over a cookie the edge returns', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } });
    const edge = { customSessionRequestInputOf: () => ({ cookie: 'session_id=forged' }) } as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1' });
  });
});
