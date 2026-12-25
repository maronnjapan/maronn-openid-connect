import { step } from '../../../../../endpoints/step.js';

export { decideLoginCompletion } from '../../../../../endpoints/login/steps/decide-login-completion.js';

export const meta = step({
  id: 'decide-login-completion',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'decide',
  label: 'ログインを終えるか、次の方式を求めるかを決める',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'decideLoginCompletion',
  consumes: ['input', 'transactionId', 'transaction', 'user'],
  produces: ['login'],
  removable: false,
});
