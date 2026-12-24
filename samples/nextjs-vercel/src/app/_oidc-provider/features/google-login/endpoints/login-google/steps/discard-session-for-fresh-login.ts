import { step } from '../../../../../endpoints/step';

export { discardSessionForFreshLogin } from '../../../../../endpoints/login/steps/discard-session-for-fresh-login';

export const meta = step({
  id: 'discard-session-for-fresh-login',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'persist',
  label: 'prompt=login: 既存のセッションを破棄する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'discardSessionForFreshLogin',
  consumes: ['input', 'transactionId', 'transaction'],
  produces: [],
  removable: false,
});
