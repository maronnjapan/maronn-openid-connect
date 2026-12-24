import { describe, expect, it } from 'vitest';
import { redirectWithCookies, withCookies } from './respond.js';

describe('withCookies', () => {
  it('should add the cookies after those of the answer and keep the rest of it', () => {
    const response = { status: 201, headers: { 'Content-Type': 'text/html; charset=UTF-8' }, cookies: ['a=1; Path=/'], body: '<p>hello</p>' };

    expect(withCookies(response, ['b=2; Path=/', 'c=3; Path=/'])).toEqual({
      status: 201,
      headers: { 'Content-Type': 'text/html; charset=UTF-8' },
      cookies: ['a=1; Path=/', 'b=2; Path=/', 'c=3; Path=/'],
      body: '<p>hello</p>',
    });
  });
});

describe('redirectWithCookies', () => {
  it('should answer 302 with the Location and every cookie', () => {
    expect(redirectWithCookies('https://op.example.com/consent', ['session_id=abc; Path=/'])).toEqual({
      status: 302,
      headers: { Location: 'https://op.example.com/consent' },
      cookies: ['session_id=abc; Path=/'],
      body: null,
    });
  });

  it('should answer with the given status and no cookie when there are none', () => {
    const response = redirectWithCookies('https://rp.example.com/logged-out', [], 303);

    expect(response.status).toBe(303);
    expect(response.cookies).toEqual([]);
  });
});
