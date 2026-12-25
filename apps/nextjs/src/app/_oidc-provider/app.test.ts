import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../test-support/context';
import { loginMethodsFor, loginMethodViewsFor } from './app';
import type { LoginMethod } from './endpoints/login/login-method';
import type { LoginMethodView } from './endpoints/login/login-method-view';
import { passwordLogin } from './endpoints/login/password-login';
import { googleLoginMethod } from './features/google-login/login-method';
import { googleLoginMethodView } from './features/google-login/views';

/** A login method that takes no form of its own. */
function loginMethodOf(id: string): LoginMethod {
  return { id, describe: async () => ({}) };
}

function loginMethodViewOf(id: string): LoginMethodView {
  return { id, render: () => id };
}

describe('createProviderDependencies', () => {
  it('should hand the login methods and the policy of the options to the steps', async () => {
    const code = loginMethodOf('code');
    const loginPolicy = () => ({ complete: true }) as const;

    const { deps } = await providerDependencies({ options: { loginMethods: [passwordLogin, code], loginPolicy } });

    expect(deps.loginMethods).toEqual([passwordLogin, code, googleLoginMethod]);
    expect(deps.loginPolicy).toBe(loginPolicy);
  });
});

describe('loginMethodsFor', () => {
  it('should offer the password and the login methods of the enabled features by default', () => {
    expect(loginMethodsFor({})).toEqual([passwordLogin, googleLoginMethod]);
  });

  it('should reject an option that repeats the id of a method of a feature', () => {
    expect(() => loginMethodsFor({ loginMethods: [passwordLogin, loginMethodOf('google')] })).toThrow(
      'Two login methods have the id "google"',
    );
  });
});

describe('loginMethodViewsFor', () => {
  it('should list the views of the option before those of the enabled features, so an app can replace them', () => {
    const views = [loginMethodViewOf('code'), loginMethodViewOf('google')];

    expect(loginMethodViewsFor({})).toEqual([googleLoginMethodView]);
    expect(loginMethodViewsFor({ loginMethodViews: views })).toEqual([...views, googleLoginMethodView]);
  });
});
