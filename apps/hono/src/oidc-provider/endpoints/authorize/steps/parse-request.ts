import { type AuthorizationOutcome, type AuthorizationRequestInput, isAuthorizationRequestParams } from '../outcome.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'authorize',
  kind: 'parse',
  label: '認可リクエストを解析する',
  spec: 'OIDC Core 1.0 §3.1.2.1 / §13.2',
  function: 'parseAuthorizationRequest',
  consumes: [],
  produces: ['params'],
  removable: false,
});

/**
 * 認可リクエストから、このステップが読む値。
 *
 * 縁のマッパー（request.ts の `authorizationHttpRequestOf()`）が、加工しない値を入れる。
 */
export interface AuthorizationHttpRequestInput {
  /** HTTP メソッド。`POST` ならパラメータをボディから、それ以外ならクエリから読む。 */
  method: string;
  /** リクエストの URL。`POST` でなければ、パラメータはこのクエリにある。 */
  url: string;
  /** `Content-Type` ヘッダーの値。無ければ null。 */
  contentType: string | null;
  /** `POST` のボディ。読めなかったときは null。`POST` でなければ読まないので null。 */
  body: string | null;
}

/**
 * パラメータを集め、重複した名前があればそれも返す。
 *
 * 認可リクエストでは、同じパラメータを繰り返せない（OIDC Core 1.0 §3.1.2.1、RFC 6749 §3.1）。
 * `Object.fromEntries(searchParams)` は重複した名前の最後の値を黙って残すので、`response_type=code&response_type=token` のようなリクエストを通してしまう。
 * そのため、パラメータを一つずつ調べ、すでに出た名前に出会った時点で、そこまでのパラメータと重複した名前（`duplicateKey`）を返す。
 */
function collectUniqueParams(
  searchParams: URLSearchParams,
): { params: Record<string, string>; duplicateKey?: string } {
  const params: Record<string, string> = {};
  const seen = new Set<string>();
  for (const [key, value] of searchParams) {
    if (seen.has(key)) {
      return { params, duplicateKey: key };
    }
    seen.add(key);
    params[key] = value;
  }
  return { params };
}

/**
 * `Content-Type` のメディアタイプが `application/x-www-form-urlencoded` なら true を返す。
 *
 * メディアタイプは大文字と小文字を区別せず（RFC 9110 §8.3.1）、`; charset=UTF-8` のようなパラメータが付くことがあるので、値を小文字にし、最初の `;` から後ろを捨て、前後の空白を除いてから比べる。
 * `application/x-www-form-urlencodedx` のように、その名前で始まるだけのメディアタイプは別のものなので、一致とみなさない。
 *
 * @spec OIDC Core 1.0 §13.2
 */
function isFormUrlEncoded(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/x-www-form-urlencoded';
}

/**
 * クエリかボディからパラメータを読み取って返す。
 *
 * `POST` ならボディから、それ以外（`GET`）ならクエリから読み取る。
 * `POST` の `Content-Type` のメディアタイプが `application/x-www-form-urlencoded` でなければ、`null` を返す。
 * 重複した名前は、`collectUniqueParams()` が `duplicateKey` に入れて返す。
 *
 * @throws {Error} `POST` のボディを読めなかったとき
 * @spec OIDC Core 1.0 §3.1.2.1
 * @spec OIDC Core 1.0 §13.2
 */
function parseAuthorizationRequestParams(
  input: AuthorizationHttpRequestInput,
): { params: Record<string, string>; duplicateKey?: string } | null {
  if (input.method === 'POST') {
    // `POST` は `application/x-www-form-urlencoded` で送る必要があるので、そうでなければ `null` を返す（OIDC Core 1.0 §13.2）。
    if (!isFormUrlEncoded(input.contentType ?? '')) {
      return null;
    }
    if (input.body === null) {
      throw new Error('The body of the authorization request could not be read');
    }
    // 重複した名前を見つけられるよう、ボディを文字列のまま `URLSearchParams` で順にたどる。
    // フォームを名前ごとにまとめる読み方は、重複した名前を黙って一つにしてしまう。
    return collectUniqueParams(new URLSearchParams(input.body));
  }
  return collectUniqueParams(new URL(input.url).searchParams);
}

/**
 * 認可リクエストを解析し、パラメータを返す。
 *
 * 次のリクエストには、パラメータの代わりに `bad_request` の結果（`invalid_request`）を返す。
 * - `POST` で、ボディが `application/x-www-form-urlencoded` でない。
 * - 同じパラメータが繰り返されている。
 * - `client_id` が無い。
 *
 * まだトランザクションが無いので、これらには画面ではなく JSON の OAuth のエラーレスポンスで応答する。
 *
 * @throws {Error} `POST` のボディを読めなかったとき（パイプラインが `server_error` の結果にする）
 * @spec OIDC Core 1.0 §3.1.2.1
 * @spec OIDC Core 1.0 §13.2
 * @spec RFC 6749 §3.1
 */
export function parseAuthorizationRequest(
  input: AuthorizationHttpRequestInput,
): { params: AuthorizationRequestInput } | AuthorizationOutcome {
  const parsed = parseAuthorizationRequestParams(input);

  if (parsed === null) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: 'Authorization POST requests must use application/x-www-form-urlencoded' };
  }

  // 同じパラメータが繰り返されていれば、`bad_request` の結果を返す（OIDC Core 1.0 §3.1.2.1、RFC 6749 §3.1）。
  if (parsed.duplicateKey !== undefined) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: `Parameter "${parsed.duplicateKey}" must not be repeated` };
  }

  const rawParams = parsed.params;

  if (!isAuthorizationRequestParams(rawParams)) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: 'Missing required parameter: client_id' };
  }

  return { params: rawParams };
}
