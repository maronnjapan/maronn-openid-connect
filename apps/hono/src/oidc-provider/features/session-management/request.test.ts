import { describe, expect, it } from 'vitest';
import { providerRequestTo } from '../../../test-support/context.js';
import { originCheckInputOf } from './request.js';

describe('originCheckInputOf', () => {
  it('should take client_id and origin out of the query', () => {
    const request = providerRequestTo('/session/check/origin?client_id=my%20client&origin=https%3A%2F%2Frp.example.com');

    expect(originCheckInputOf(request)).toEqual({ clientId: 'my client', origin: 'https://rp.example.com' });
  });

  it('should take the first of repeated parameters', () => {
    const request = providerRequestTo('/session/check/origin?client_id=a&client_id=b&origin=https%3A%2F%2Fone&origin=https%3A%2F%2Ftwo');

    expect(originCheckInputOf(request)).toEqual({ clientId: 'a', origin: 'https://one' });
  });

  it('should give null for parameters the query does not have', () => {
    expect(originCheckInputOf(providerRequestTo('/session/check/origin'))).toEqual({ clientId: null, origin: null });
  });
});
