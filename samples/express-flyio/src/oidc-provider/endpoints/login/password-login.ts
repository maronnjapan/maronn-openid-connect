import type { ProviderDependencies } from '../../dependencies.js';
import type { CompletedLoginMethod } from '../../session.js';
import type { LoginAttemptInput, LoginMethod, LoginMethodResult } from './login-method.js';

export const PASSWORD_LOGIN_ID = 'password';

const PASSWORD_AMR = ['pwd'];

export async function authenticateWithPassword(
  deps: Pick<ProviderDependencies, 'userStore'>,
  form: LoginAttemptInput['form'],
): Promise<LoginMethodResult> {
  const user = await deps.userStore.authenticate(form['username'] ?? '', form['password'] ?? '');
  return user ? { kind: 'authenticated', subject: user.sub, amr: PASSWORD_AMR } : { kind: 'failed' };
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

export function offersPasswordLogin(deps: Pick<ProviderDependencies, 'loginMethods'>): boolean {
  return deps.loginMethods.some(({ id }) => id === PASSWORD_LOGIN_ID);
}

export function completedPasswordLogin(): CompletedLoginMethod {
  return { method: PASSWORD_LOGIN_ID, amr: PASSWORD_AMR, time: Math.floor(Date.now() / 1000) };
}
