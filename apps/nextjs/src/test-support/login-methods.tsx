/**
 * A login method an app adds, for the loginMethods and loginMethodViews
 * options: a fixed code, which signs in only an End-User another method has
 * identified. Its form is on the first login page too, beside the password
 * form, so the tests can cover a page with several forms. The methods an OP
 * would really add (TOTP, a passkey, a code sent by email) are tested in
 * apps/hono, whose login steps are the same files.
 */
import type { LoginMethod } from '../app/_oidc-provider/endpoints/login/login-method';
import { LoginMethodForm } from '../app/_oidc-provider/endpoints/login/login-method-form';
import type { LoginMethodView } from '../app/_oidc-provider/endpoints/login/login-method-view';

export const codeLogin: LoginMethod<{ digits: number }> = {
  id: 'code',
  async describe() {
    return { digits: 6 };
  },
  async authenticate(_deps, { subject, form }) {
    return subject !== undefined && form['code'] === '123456'
      ? { kind: 'authenticated', subject, amr: ['otp'] }
      : { kind: 'failed' };
  },
};

export const codeLoginView: LoginMethodView<{ digits: number }> = {
  id: 'code',
  render: ({ digits }, { Script, ...form }) => (
    <LoginMethodForm {...form}>
      <Script src="/code.js" />
      <input name="code" maxLength={digits} />
    </LoginMethodForm>
  ),
};
