import { selectRequestedAcrValues, type AuthTransaction } from './core/index.js';
import type { ProviderDependencies } from './dependencies.js';
import type { CompletedLoginMethod, ProviderSession, SessionRequestInput } from './session.js';

export interface LoginPolicyInput {
  subject: string;
  completed: readonly CompletedLoginMethod[];
  clientId: string;
  scopes: readonly string[];
  requestedAcrValues: string | undefined;
  request: SessionRequestInput;
}

export type LoginPolicyDecision = { complete: true } | { next: readonly string[] };

export type LoginPolicy = (input: LoginPolicyInput) => LoginPolicyDecision | Promise<LoginPolicyDecision>;

export type LoginRequirement = { complete: true } | { complete: false; next: readonly string[] | undefined };

export async function evaluateLoginPolicy(
  deps: Pick<ProviderDependencies, 'loginPolicy' | 'loginMethods'>,
  input: LoginPolicyInput,
): Promise<LoginRequirement> {
  if (deps.loginPolicy === undefined) return { complete: true };
  // [^login-policy.1]
  if (input.completed.length === 0) return { complete: false, next: undefined };

  const decision = await deps.loginPolicy(input);
  if ('complete' in decision && decision.complete === true) return { complete: true };

  // [^login-policy.2]
  const next = 'next' in decision ? decision.next : [];
  if (next.length === 0) {
    throw new Error('loginPolicy must return { complete: true }, or { next } with at least one login method');
  }
  const unknown = next.filter((id) => !deps.loginMethods.some((method) => method.id === id));
  if (unknown.length > 0) {
    throw new Error(`loginPolicy asked for login methods that are not configured: ${unknown.join(', ')}`);
  }
  return { complete: false, next };
}

export function loginPolicyInputOf(
  transaction: AuthTransaction,
  login: Pick<ProviderSession, 'subject' | 'loginMethods'>,
  request: SessionRequestInput,
): LoginPolicyInput {
  return {
    subject: login.subject,
    completed: login.loginMethods ?? [],
    clientId: transaction.clientId,
    scopes: transaction.scope.split(' ').filter(Boolean),
    requestedAcrValues: selectRequestedAcrValues(transaction.acrValues, transaction.claims),
    request,
  };
}

export async function sessionMeetsLoginPolicy(
  deps: Pick<ProviderDependencies, 'loginPolicy' | 'loginMethods'>,
  session: Pick<ProviderSession, 'subject' | 'loginMethods'>,
  requested: { clientId: string; scope: readonly string[]; acrValues?: string },
  request: SessionRequestInput,
): Promise<boolean> {
  const requirement = await evaluateLoginPolicy(deps, {
    subject: session.subject,
    completed: session.loginMethods ?? [],
    clientId: requested.clientId,
    scopes: requested.scope,
    requestedAcrValues: requested.acrValues,
    request,
  });
  return requirement.complete;
}

export function missingLoginMethodsError(): { kind: 'error'; error: string; statusCode: number } {
  return {
    kind: 'error',
    error: 'Sign in from an application with every login method this provider requires, then try again.',
    statusCode: 403,
  };
}
