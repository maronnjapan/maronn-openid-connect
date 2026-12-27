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
