import type { AuthTransaction } from '../../core/index.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { loginChallengeOf, loginProgressOf } from '../../login-progress.js';
import type { SessionRequestInput } from '../../session.js';

export interface LoginMethodInput<TState = unknown> {
  transactionId: string;
  transaction: AuthTransaction;
  subject: string | undefined;
  challenge: string;
  state: TState | undefined;
  request: SessionRequestInput;
}

export interface LoginAttemptInput<TState = unknown> extends LoginMethodInput<TState> {
  form: Readonly<Record<string, string | undefined>>;
}

export type LoginMethodResult<TState = unknown> =
  | { kind: 'authenticated'; subject: string; amr?: readonly string[] }
  | { kind: 'failed' }
  | { kind: 'continue'; state: TState };

export interface LoginMethod<TDisplay = unknown, TState = unknown> {
  readonly id: string;
  describe(deps: ProviderDependencies, input: LoginMethodInput<TState>): Promise<TDisplay | undefined>;
  authenticate?(deps: ProviderDependencies, input: LoginAttemptInput<TState>): Promise<LoginMethodResult<TState>>;
}

export interface LoginMethodDisplay {
  id: string;
  display: unknown;
}

export function configuredLoginMethods(methods: readonly LoginMethod[]): readonly LoginMethod[] {
  const ids = methods.map(({ id }) => id);
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (repeated !== undefined) throw new Error(`Two login methods have the id "${repeated}"`);
  return methods;
}

export function isLoginMethodOffered(transaction: AuthTransaction, id: string): boolean {
  const { next } = loginProgressOf(transaction);
  return next === undefined || next.includes(id);
}

export async function loginMethodInputOf(
  method: Pick<LoginMethod, 'id'>,
  transactionId: string,
  transaction: AuthTransaction,
  request: SessionRequestInput,
): Promise<LoginMethodInput> {
  const { subject, states } = loginProgressOf(transaction);
  return {
    transactionId,
    transaction,
    subject,
    challenge: await loginChallengeOf(transaction, method.id),
    state: states?.[method.id],
    request,
  };
}
