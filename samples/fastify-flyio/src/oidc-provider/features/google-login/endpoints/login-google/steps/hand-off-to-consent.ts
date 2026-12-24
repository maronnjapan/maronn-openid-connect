import { step } from '../../../../../endpoints/step.js';

export { handOffToConsent } from '../../../../../endpoints/login/steps/hand-off-to-consent.js';

export const meta = step({
  id: 'hand-off-to-consent',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'persist',
  label: '認証したサブジェクトを同意のために保存する',
  function: 'handOffToConsent',
  consumes: ['transactionId', 'subject', 'sessionId', 'authTime'],
  produces: ['outcome'],
  removable: false,
});
