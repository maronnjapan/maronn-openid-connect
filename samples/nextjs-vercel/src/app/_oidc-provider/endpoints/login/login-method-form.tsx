import type { ReactNode } from 'react';
import { buildTransactionPath } from '../../core';
import type { LoginMethodViewInput } from './login-method-view';

export function LoginMethodForm({
  loginMethod,
  transactionId,
  csrfToken,
  children,
}: Omit<LoginMethodViewInput, 'Script'> & { children?: ReactNode }): ReactNode {
  return (
    <form method="post" action={buildTransactionPath('/login/submit', transactionId)}>
      <input type="hidden" name="transaction_id" value={transactionId} />
      <input type="hidden" name="csrf_token" value={csrfToken} />
      <input type="hidden" name="login_method" value={loginMethod} />
      {children}
    </form>
  );
}
