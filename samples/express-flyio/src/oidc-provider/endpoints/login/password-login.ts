import type { ProviderDependencies } from '../../dependencies.js';
import type { LoginAttemptInput, LoginMethod, LoginMethodResult } from './login-method.js';

export const PASSWORD_LOGIN_ID = 'password';

export async function authenticateWithPassword(
  deps: Pick<ProviderDependencies, 'userStore'>,
  form: LoginAttemptInput['form'],
): Promise<LoginMethodResult> {
  const user = await deps.userStore.authenticate(form['username'] ?? '', form['password'] ?? '');
  return user ? { kind: 'authenticated', subject: user.sub, amr: ['pwd'] } : { kind: 'failed' };
}

export function createPasswordLogin(): LoginMethod<Record<string, never>> {
  return {
    id: PASSWORD_LOGIN_ID,
    async describe() {
      return {};
    },
    authenticate(deps, { form }) {
      return authenticateWithPassword(deps, form);
    },
  };
}

export const passwordLogin = createPasswordLogin();
