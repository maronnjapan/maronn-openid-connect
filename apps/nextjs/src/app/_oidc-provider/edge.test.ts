import { describe, expect, it } from 'vitest';
import { requestTo } from '../../test-support/context';
import { sessionRequestInputOf, type ProviderEdge } from './edge';

/** The edge of an app that added no member to SessionRequestInput. */
const emptyEdge: ProviderEdge = { customSessionRequestInputOf: () => ({}) };

describe('sessionRequestInputOf', () => {
  it('should return the Cookie header of the request', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1; other=1' } });

    expect(sessionRequestInputOf(request, emptyEdge)).toEqual({ cookie: 'session_id=sid-1; other=1' });
  });

  it('should return null for a request without a Cookie header', () => {
    expect(sessionRequestInputOf(requestTo('/authorize'), emptyEdge)).toEqual({ cookie: null });
  });

  it('should add the values the edge takes out of the request', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1', 'X-Device-Id': 'device-1' } });
    const edge = {
      customSessionRequestInputOf: (received: Request) => ({ deviceId: received.headers.get('X-Device-Id') }),
    } as unknown as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1', deviceId: 'device-1' });
  });

  it('should keep the Cookie header of the request over a cookie the edge returns', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } });
    const edge = { customSessionRequestInputOf: () => ({ cookie: 'session_id=forged' }) } as unknown as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1' });
  });
});
