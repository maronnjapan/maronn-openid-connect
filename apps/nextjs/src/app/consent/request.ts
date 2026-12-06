/**
 * The edge of the consent page and of the Route Handler of its form: the
 * values their steps read that the mappers of
 * _oidc-provider/endpoints/consent/request.ts do not take out of a Request.
 *
 * A page has no Request: transactionReferenceOfPage() takes the same values
 * out of the request headers (headers() of next/headers) and the query
 * (searchParams) the page receives. The Route Handler reads the fields of the
 * form with consentSubmissionOf(), from the FormData it read.
 */
import type { ConsentSubmission } from '../_oidc-provider/endpoints/consent/screen';
import type { TransactionReferenceInput } from '../_oidc-provider/endpoints/consent/steps/load-transaction';

/** The query of the consent page, as Next.js hands it to the page (searchParams). */
export interface ConsentPageQuery {
  transaction_id?: string | string[];
}

/**
 * ページのリクエストヘッダーとクエリから、トランザクションを指す `Cookie` ヘッダーと、URL の `transaction_id` を取り出して返す。
 *
 * `headers` は `next/headers` の `headers()` が返すリクエストヘッダー、`query` はページが受け取るクエリ（`searchParams`）である。
 * URL の `transaction_id` は、クエリにある順にすべて返す。
 */
export function transactionReferenceOfPage(
  headers: Pick<Headers, 'get'>,
  query: ConsentPageQuery,
): TransactionReferenceInput {
  const transactionIds = query.transaction_id;
  return {
    cookie: headers.get('Cookie'),
    urlTransactionIds: transactionIds === undefined ? [] : Array.isArray(transactionIds) ? transactionIds : [transactionIds],
  };
}

/**
 * 同意フォームの欄から、同意のステップが読む値を取り出して返す。
 *
 * `transaction_id` は、欄がちょうど一つのときだけその値を返し、ないときと繰り返されたときは空文字を返す。
 * 空文字はどのトランザクションの ID とも一致しないので、そのフォームはトランザクションの照合で拒否される。
 * `csrf_token` と `action`（押されたボタンの値）は最初の値を返し、ないときは空文字を返す。
 */
export function consentSubmissionOf(form: FormData): ConsentSubmission {
  const transactionIds = form.getAll('transaction_id');
  return {
    transactionId: transactionIds.length === 1 ? String(transactionIds[0]) : '',
    csrfToken: String(form.get('csrf_token') ?? ''),
    action: String(form.get('action') ?? ''),
  };
}
