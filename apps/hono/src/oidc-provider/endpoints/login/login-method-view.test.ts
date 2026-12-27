import { describe, expect, it } from 'vitest';
import { loginMethodViewOf, type LoginMethodView } from './login-method-view.js';

function viewWith(id: string): LoginMethodView {
  return { id, render: () => '' as never };
}

describe('loginMethodViewOf', () => {
  it('should return the first view of the login method', () => {
    const own = viewWith('google');
    const ofTheFeature = viewWith('google');

    expect(loginMethodViewOf([viewWith('totp'), own, ofTheFeature], 'google')).toBe(own);
  });

  it('should name the option to set when the login method has no view', () => {
    expect(() => loginMethodViewOf([viewWith('totp')], 'passkey')).toThrow(
      'The login method "passkey" has no view. Add one to the loginMethodViews option.',
    );
  });
});
