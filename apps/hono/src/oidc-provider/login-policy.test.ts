import { describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../test-support/context.js';
import { totpLogin } from '../test-support/login-methods.js';
import { sampleTransaction } from '../test-support/screens.js';
import { passwordLogin } from './endpoints/login/password-login.js';
import {
  evaluateLoginPolicy,
  loginPolicyInputOf,
  missingLoginMethodsError,
  sessionMeetsLoginPolicy,
  type LoginPolicy,
  type LoginPolicyDecision,
  type LoginPolicyInput,
} from './login-policy.js';

const REQUEST = { cookie: 'session_id=session-1' };
const PASSWORD = { method: 'password', amr: ['pwd'], time: 1767225600 };

/** What the policy is asked after alice signed in with the methods. */
function inputOf(completed: LoginPolicyInput['completed']): LoginPolicyInput {
  return {
    subject: 'alice',
    completed,
    clientId: 'client-1',
    scopes: ['openid'],
    requestedAcrValues: undefined,
    request: REQUEST,
  };
}

/** The dependencies of a provider with a password and a TOTP login, and the policy. */
async function depsWith(loginPolicy?: LoginPolicy) {
  const { deps } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy },
  });
  return deps;
}

describe('evaluateLoginPolicy', () => {
  it('should complete the login without a loginPolicy, whatever is known of it', async () => {
    const deps = await depsWith();

    expect(await evaluateLoginPolicy(deps, inputOf([PASSWORD]))).toEqual({ complete: true });
    expect(await evaluateLoginPolicy(deps, inputOf([]))).toEqual({ complete: true });
  });

  it('should answer what the policy decides from the completed methods', async () => {
    const policy = vi.fn(({ completed }: LoginPolicyInput) =>
      completed.length === 2 ? ({ complete: true } as const) : { next: ['totp'] },
    );
    const deps = await depsWith(policy);
    const totp = { method: 'totp', amr: ['otp'], time: 1767225610 };

    expect(await evaluateLoginPolicy(deps, inputOf([PASSWORD]))).toEqual({ complete: false, next: ['totp'] });
    expect(await evaluateLoginPolicy(deps, inputOf([PASSWORD, totp]))).toEqual({ complete: true });
    expect(policy.mock.calls).toEqual([[inputOf([PASSWORD])], [inputOf([PASSWORD, totp])]]);
  });

  // A session of before the policy was configured holds no record of its login: any method may start the login.
  it('should ask for a login without asking the policy when no completed method is known', async () => {
    const policy = vi.fn(() => ({ complete: true }) as const);

    expect(await evaluateLoginPolicy(await depsWith(policy), inputOf([]))).toEqual({ complete: false, next: undefined });
    expect(policy).not.toHaveBeenCalled();
  });

  it('should reject a policy that asks for a method the provider does not have', async () => {
    const deps = await depsWith(() => ({ next: ['totp', 'passkey', 'sms'] }));

    await expect(evaluateLoginPolicy(deps, inputOf([PASSWORD]))).rejects.toThrow(
      'loginPolicy asked for login methods that are not configured: passkey, sms',
    );
  });

  // Anything but { complete: true } leaves the login open: a mistake in the policy never signs the End-User in.
  it.each<[string, unknown]>([
    ['an empty next', { next: [] }],
    ['complete: false', { complete: false }],
    ['a truthy complete that is not true', { complete: 'yes' }],
    ['an empty object', {}],
  ])('should reject a policy that returns %s', async (_name, decision) => {
    const deps = await depsWith(() => decision as LoginPolicyDecision);

    await expect(evaluateLoginPolicy(deps, inputOf([PASSWORD]))).rejects.toThrow(
      'loginPolicy must return { complete: true }, or { next } with at least one login method',
    );
  });
});

describe('loginPolicyInputOf', () => {
  it('should take the client, the scopes and acr_values from the transaction', () => {
    const transaction = sampleTransaction({ scope: 'openid payments', acrValues: 'urn:example:mfa urn:example:pwd' });

    expect(loginPolicyInputOf(transaction, { subject: 'alice', loginMethods: [PASSWORD] }, REQUEST)).toEqual({
      subject: 'alice',
      completed: [PASSWORD],
      clientId: 'client-1',
      scopes: ['openid', 'payments'],
      requestedAcrValues: 'urn:example:mfa urn:example:pwd',
      request: REQUEST,
    });
  });

  // OIDC Core 1.0 §5.5.1.1: the claims parameter requests acr as an Essential Claim with a list of values.
  it('should take the acr values the claims parameter requests', () => {
    const transaction = sampleTransaction({
      claims: { id_token: { acr: { essential: true, values: ['urn:example:mfa'] } } },
    });

    expect(loginPolicyInputOf(transaction, { subject: 'alice' }, REQUEST).requestedAcrValues).toBe('urn:example:mfa');
  });

  it('should hand over no completed method for a login whose methods are not known', () => {
    const input = loginPolicyInputOf(sampleTransaction(), { subject: 'alice' }, REQUEST);

    expect(input).toMatchObject({ completed: [], requestedAcrValues: undefined });
  });
});

describe('sessionMeetsLoginPolicy', () => {
  const requested = { clientId: 'device-client', scope: ['openid', 'email'], acrValues: 'urn:example:mfa' };

  it('should accept every session without a loginPolicy', async () => {
    expect(await sessionMeetsLoginPolicy(await depsWith(), { subject: 'alice' }, requested, REQUEST)).toBe(true);
  });

  it('should ask the policy with the methods of the session and what the client requested', async () => {
    const policy = vi.fn((_input: LoginPolicyInput) => ({ next: ['totp'] }));
    const session = { subject: 'alice', loginMethods: [PASSWORD] };

    expect(await sessionMeetsLoginPolicy(await depsWith(policy), session, requested, REQUEST)).toBe(false);
    expect(policy.mock.calls).toEqual([
      [
        {
          subject: 'alice',
          completed: [PASSWORD],
          clientId: 'device-client',
          scopes: ['openid', 'email'],
          requestedAcrValues: 'urn:example:mfa',
          request: REQUEST,
        },
      ],
    ]);
  });

  it('should refuse a session without a record of its login methods', async () => {
    const deps = await depsWith(() => ({ complete: true }));

    expect(await sessionMeetsLoginPolicy(deps, { subject: 'alice' }, requested, REQUEST)).toBe(false);
  });
});

describe('missingLoginMethodsError', () => {
  it('should be a 403 that tells the End-User to sign in from an application first', () => {
    expect(missingLoginMethodsError()).toEqual({
      kind: 'error',
      error: 'Sign in from an application with every login method this provider requires, then try again.',
      statusCode: 403,
    });
  });
});
