/**
 * The values a page reads from its request (the mapper of the React pages).
 *
 * A page has no Request: it reads the headers of the request with headers()
 * of next/headers and the query from its searchParams. The mapper below
 * returns the same type the Request mappers of the Route Handlers return
 * (endpoints/login/request.ts, endpoints/consent/request.ts), so the pages
 * call the same functions with it. It only takes values out: checking them is
 * the steps' work.
 */
import { headers } from 'next/headers';
import type { TransactionReference } from '../cookies';

/** The query of a page: a name with one value, or with several when it was repeated. */
export type PageSearchParams = Readonly<Record<string, string | string[] | undefined>>;

/**
 * ページのリクエストから、ブラウザが指すトランザクションを示す値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、URL のクエリにある `transaction_id` の値のすべてである。
 * ログインと同意のページが、トランザクションを読み込むステップに渡す。
 */
export async function transactionReferenceOf(searchParams: PageSearchParams): Promise<TransactionReference> {
  const transactionIds = searchParams.transaction_id;
  return {
    cookie: (await headers()).get('Cookie'),
    urlTransactionIds: transactionIds === undefined ? [] : [transactionIds].flat(),
  };
}
