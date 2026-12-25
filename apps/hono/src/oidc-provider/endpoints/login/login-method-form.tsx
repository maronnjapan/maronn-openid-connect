/** @jsxImportSource hono/jsx */
import type { Child } from 'hono/jsx';
import type { JSX } from 'hono/jsx/jsx-runtime';
import { buildTransactionPath } from '../../core/index.js';
import type { LoginMethodViewInput } from './login-method-view.js';

export function LoginMethodForm(props: LoginMethodViewInput & { children?: Child }): JSX.Element {
  return (
    <form method="post" action={buildTransactionPath('/login', props.transactionId)}>
      <input type="hidden" name="transaction_id" value={props.transactionId} />
      <input type="hidden" name="csrf_token" value={props.csrfToken} />
      <input type="hidden" name="login_method" value={props.loginMethod} />
      {props.children}
    </form>
  );
}
