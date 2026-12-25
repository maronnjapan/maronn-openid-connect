import { step } from '../../../../../endpoints/step.js';

export { establishBrowserSession } from '../../../../../endpoints/login/steps/establish-session.js';

export const meta = step({
  id: 'establish-session',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'persist',
  label: 'ブラウザに OP のセッションを確立する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'establishBrowserSession',
  consumes: ['user', 'login'],
  produces: ['sessionId', 'authTime'],
  removable: false,
});
