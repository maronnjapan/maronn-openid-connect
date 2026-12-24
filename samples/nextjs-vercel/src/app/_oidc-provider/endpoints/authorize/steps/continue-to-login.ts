import { buildTransactionCookie } from '../../../cookies';
import type { AuthorizationOutcome } from '../outcome';
import { step } from '../../step';

export const meta = step({
  id: 'continue-to-login',
  endpoint: 'authorize',
  kind: 'respond',
  label: 'ログイン画面へ進む',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'continueToLogin',
  consumes: ['transactionId', 'transactionTtlSeconds'],
  produces: [],
  removable: false,
});

export function continueToLogin(transactionId: string, transactionTtlSeconds: number): AuthorizationOutcome {
  return { kind: 'login', transactionId, cookies: [buildTransactionCookie(transactionId, transactionTtlSeconds)] };
}
