import { step } from '../../../../../endpoints/step';

export { loadTransactionById } from '../../../../../endpoints/login/steps/load-transaction';

export const meta = step({
  id: 'load-transaction',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'resolve',
  label: 'nonce を発行したトランザクションを読み込む',
  function: 'loadTransactionById',
  consumes: ['transactionId'],
  produces: ['transaction'],
  removable: false,
});
