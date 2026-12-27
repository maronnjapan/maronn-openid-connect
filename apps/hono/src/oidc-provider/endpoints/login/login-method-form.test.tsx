/** @jsxImportSource hono/jsx */
import { describe, expect, it } from 'vitest';
import { htmlOf } from '../../../test-support/extensions.js';
import { LoginMethodForm } from './login-method-form.js';

describe('LoginMethodForm', () => {
  // The login step checks every one of these values before it hands the form to the login method.
  it('should post the transaction, the csrf_token and the login method with the fields of the method', async () => {
    const html = await htmlOf(
      <LoginMethodForm loginMethod="totp" transactionId="txn-1" csrfToken="csrf-1">
        <input name="code" />
      </LoginMethodForm>,
    );

    expect(html).toBe(
      '<form method="post" action="/login?transaction_id=txn-1">' +
        '<input type="hidden" name="transaction_id" value="txn-1"/>' +
        '<input type="hidden" name="csrf_token" value="csrf-1"/>' +
        '<input type="hidden" name="login_method" value="totp"/>' +
        '<input name="code"/></form>',
    );
  });

  it('should escape the values', async () => {
    const html = await htmlOf(<LoginMethodForm loginMethod={'"><b>'} transactionId={'"&'} csrfToken={'<i>'} />);

    expect(html).toBe(
      '<form method="post" action="/login?transaction_id=%22%26">' +
        '<input type="hidden" name="transaction_id" value="&quot;&amp;"/>' +
        '<input type="hidden" name="csrf_token" value="&lt;i&gt;"/>' +
        '<input type="hidden" name="login_method" value="&quot;&gt;&lt;b&gt;"/></form>',
    );
  });
});
