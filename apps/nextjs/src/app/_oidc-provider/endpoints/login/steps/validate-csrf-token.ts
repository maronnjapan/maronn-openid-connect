import { validateCsrfToken, type AuthTransaction } from '../../../core';
import { type LoginError, transactionErrorOutcome } from '../screen';
import { step } from '../../step';

export const meta = step({
  id: 'validate-csrf-token',
  endpoint: 'login',
  kind: 'validate',
  label: 'csrf_token をトランザクションと照合する',
  function: 'validateLoginCsrfToken',
  consumes: ['transaction', 'csrfToken'],
  produces: [],
  removable: false,
});

export function validateLoginCsrfToken(
  transaction: AuthTransaction,
  csrfToken: string,
): LoginError | undefined {
  try {
    validateCsrfToken(transaction, csrfToken);
    return undefined;
  } catch (error) {
    return transactionErrorOutcome(error);
  }
}
