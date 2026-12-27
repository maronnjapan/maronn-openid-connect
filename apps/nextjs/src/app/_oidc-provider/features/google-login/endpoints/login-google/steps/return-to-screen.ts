import { step } from '../../../../../endpoints/step';

export { returnToScreen } from '../../../../../endpoints/login/steps/return-to-screen';

export const meta = step({
  id: 'return-to-screen',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'dispatch',
  label: 'ログインを求めた OP の画面へ戻す',
  function: 'returnToScreen',
  consumes: ['transactionId', 'transaction', 'sessionId'],
  produces: [],
  removable: false,
});
