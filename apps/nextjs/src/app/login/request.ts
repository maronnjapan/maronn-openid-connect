/**
 * The edge of the login page and of the Route Handler of its form: the values
 * their steps read that the mappers of
 * _oidc-provider/endpoints/login/request.ts do not take out of a Request.
 *
 * A page has no Request: transactionReferenceOfPage() takes the same values
 * out of the request headers (headers() of next/headers) and the query
 * (searchParams) the page receives. The Route Handler reads the fields of the
 * form with loginSubmissionOf(), from the FormData it read.
 */
import type { LoginSubmission } from '../_oidc-provider/endpoints/login/screen';
import type { TransactionReferenceInput } from '../_oidc-provider/endpoints/login/steps/load-transaction';

/** The query of the login page, as Next.js hands it to the page (searchParams). */
export interface LoginPageQuery {
  transaction_id?: string | string[];
  /** invalid_credentials, when submit/route.ts sends the browser back after wrong credentials. */
  error?: string;
  /** The attempts left after wrong credentials. */
  remaining?: string;
}

/**
 * ページのリクエストヘッダーとクエリから、トランザクションを指す `Cookie` ヘッダーと、URL の `transaction_id` を取り出して返す。
 *
 * `headers` は `next/headers` の `headers()` が返すリクエストヘッダー、`query` はページが受け取るクエリ（`searchParams`）である。
 * URL の `transaction_id` は、クエリにある順にすべて返す。
 */
export function transactionReferenceOfPage(
  headers: Pick<Headers, 'get'>,
  query: Pick<LoginPageQuery, 'transaction_id'>,
): TransactionReferenceInput {
  const transactionIds = query.transaction_id;
  return {
    cookie: headers.get('Cookie'),
    urlTransactionIds: transactionIds === undefined ? [] : Array.isArray(transactionIds) ? transactionIds : [transactionIds],
  };
}

/**
 * ログインフォームの欄から、ログインのステップが読む値を取り出して返す。
 *
 * `transaction_id` は、欄がちょうど一つのときだけその値を返し、ないときと繰り返されたときは空文字を返す。
 * 空文字はどのトランザクションの ID とも一致しないので、そのフォームはトランザクションの照合で拒否される。
 * ほかの欄は最初の値を返し、ないときは空文字を返す。
 */
export function loginSubmissionOf(form: FormData): LoginSubmission {
  const transactionIds = form.getAll('transaction_id');
  return {
    transactionId: transactionIds.length === 1 ? String(transactionIds[0]) : '',
    csrfToken: String(form.get('csrf_token') ?? ''),
    username: String(form.get('username') ?? ''),
    password: String(form.get('password') ?? ''),
  };
}
