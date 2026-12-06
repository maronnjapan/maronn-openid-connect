import {
  AuthTransactionErrorCode,
  getAuthTransaction,
  validateTransactionId,
  type AuthTransaction,
} from '@maronn-openid-connect/core';
import { parseTransactionId } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { type LoginError, transactionErrorOutcome } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'load-transaction',
  endpoint: 'login',
  kind: 'resolve',
  label: 'Cookie が指すトランザクションを読み込む',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'loadTransaction',
  consumes: [],
  produces: ['transactionId', 'transaction'],
  removable: false,
});

/**
 * What the step reads from the request: transactionReferenceOf() of
 * ../request.ts, or the mapper of a page that has no Request (the login page
 * of Next.js).
 */
export interface TransactionReferenceInput {
  /** The Cookie header, which carries the transaction cookie /authorize set; null when absent. */
  cookie: string | null;
  /** Every transaction_id of the query of the URL, in order; empty when the URL has none. */
  urlTransactionIds: readonly string[];
}

/**
 * Return the cookie transaction only when the URL and any submitted IDs match.
 *
 * トランザクションの ID は、`/authorize` が設定したトランザクションの Cookie（cookies.ts の `buildTransactionCookie()`）から読み、トランザクションはストアから読み込む（`loadTransactionById()`）。
 * URL の `transaction_id` は、一つだけで空でないときに限って照合に使う（`urlTransactionIdOf()`）。
 * Cookie がないとき、トランザクションが見つからないとき（すでに終わったものを含む）、期限切れのときは、代わりに表示するエラー（ステータスコード 400）を返す。
 * Cookie がないときのエラーコードは、ID が一致しないときと同じ `invalid_transaction_binding` である。
 *
 * @throws ストアの読み込みで `AuthTransactionError` 以外のエラーが起きたときは、それをそのまま投げる。
 * @spec OIDC Core 1.0 §3.1.2.3
 */
export async function loadTransaction(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  reference: TransactionReferenceInput,
  submittedTransactionIds: readonly unknown[] = [],
): Promise<{ transactionId: string; transaction: AuthTransaction } | LoginError> {
  const transactionId = parseTransactionId(reference.cookie);
  if (!transactionId) {
    return {
      kind: 'error',
      code: AuthTransactionErrorCode.InvalidTransactionBinding,
      error: 'No authorization request is in progress in this browser. Start again from the application.',
      statusCode: 400,
    };
  }
  try {
    validateTransactionId(transactionId, [urlTransactionIdOf(reference.urlTransactionIds), ...submittedTransactionIds]);
  } catch (error) {
    return transactionErrorOutcome(error);
  }
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  return { transactionId, transaction: loaded.transaction };
}

/**
 * ID でトランザクションをストアから読み込んで返す。
 *
 * ID がすでに分かっているとき（Google でのログインのコールバックなど）に使う。
 * トランザクションが見つからないとき（すでに終わったものを含む）と期限切れのときは、代わりに表示するエラー（ステータスコード 400）を返す。
 *
 * @throws ストアの読み込みで `AuthTransactionError` 以外のエラーが起きたときは、それをそのまま投げる。
 */
export async function loadTransactionById(
  deps: Pick<ProviderDependencies, 'transactionStore'>,
  transactionId: string,
): Promise<{ transaction: AuthTransaction } | LoginError> {
  try {
    return { transaction: await getAuthTransaction(transactionId, deps.transactionStore) };
  } catch (error) {
    return transactionErrorOutcome(error);
  }
}

/**
 * URL の `transaction_id` の値を返す。
 *
 * 値が一つだけで、空でないときに限って返す。
 * ないとき、空のとき、繰り返されたときは `undefined` を返し、Cookie の ID と一致しないものとして扱う（core の `getTransactionIdFromUrl()` と同じ規則）。
 */
function urlTransactionIdOf(values: readonly string[]): string | undefined {
  return values.length === 1 ? values[0] || undefined : undefined;
}
