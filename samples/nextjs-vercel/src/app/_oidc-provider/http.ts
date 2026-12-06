/**
 * Request and response helpers shared by the OP's Route Handlers and Server
 * Actions.
 *
 * - CORS: the back-channel endpoints may be called from client applications in
 *   the browser; discovery and JWKS are public. Each Route Handler exports an
 *   OPTIONS handler (corsPreflight) and wraps its answers with withCors.
 * - The steps describe their answer (EndpointResponse of
 *   endpoints/response.ts), and toResponse() turns it into the Response of the
 *   Route Handler, with the headers the steps decided for whatever response
 *   the request gets (ResponseHeaders, such as DPoP-Nonce).
 * - Responses that carry credentials are never cached (RFC 6749 §5.1 / §5.2).
 * - OAuth request parameters must not be repeated (RFC 6749 §3.1 / §3.2), which
 *   Object.fromEntries(searchParams) would hide by keeping only the last value.
 * - An error that must not reach the client ends on the OP's error page
 *   (app/oidc-error): errorPagePath() / redirectToErrorPage().
 * - The authorization response of /authorize and /consent reaches the client
 *   in the response mode the request asked for (endpoints/authorize/
 *   response-mode.ts): a redirect, or the form of the Form Post Response Mode.
 *   respondToClient() turns either into the Response.
 */
import { NextResponse } from 'next/server';
import type { AuthorizationResponse } from './endpoints/authorize/response-mode';
import type { EndpointResponse, ResponseHeaders } from './endpoints/response';
import { corsHeadersOf } from './features/feature';
import { features } from './features/enabled';
import { formPostPage } from './html';
import { config, corsOrigins } from './provider';

export interface CorsPolicy {
  origins: string | readonly string[];
  allowMethods: readonly string[];
  allowHeaders: readonly string[];
  /** Response headers a browser lets the client read beside the CORS-safelisted ones; none when left out. */
  exposeHeaders?: readonly string[];
  maxAge: number;
}

// The headers the enabled features add to clientCors (the cors hook of
// features/feature.ts). Reading features/enabled.ts here makes no import
// cycle: no feature.ts imports this module or provider.ts, so the list is
// complete when clientCors is built.
const featureCorsHeaders = corsHeadersOf(features);

/**
 * Endpoints client applications call directly (token, userinfo, introspect,
 * revoke, ...): only the origins configured in provider.ts. The enabled
 * features add headers of their own (the cors hook of features/feature.ts).
 */
export const clientCors: CorsPolicy = {
  origins: corsOrigins,
  allowMethods: ['POST', 'GET', 'OPTIONS'],
  allowHeaders: ['Authorization', 'Content-Type', ...featureCorsHeaders.allowHeaders],
  exposeHeaders: featureCorsHeaders.exposeHeaders,
  maxAge: 600,
};

/** Public metadata (discovery, JWKS): readable from any origin. */
export const publicCors: CorsPolicy = {
  origins: '*',
  allowMethods: ['GET', 'OPTIONS'],
  allowHeaders: ['Content-Type'],
  maxAge: 600,
};

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 応答には、`policy` から `corsHeaders()` が作る CORS のヘッダーを付ける。
 */
export function corsPreflight(request: Request, policy: CorsPolicy): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request, policy) });
}

/**
 * レスポンスに `policy` の CORS のヘッダーを付けて返す。
 *
 * ボディ、ステータス、ヘッダーを写した新しいレスポンスを作り、`corsHeaders()` が作る CORS のヘッダーで上書きする。
 */
export function withCors(request: Request, policy: CorsPolicy, response: Response): Response {
  const headers = new Headers(response.headers);
  corsHeaders(request, policy).forEach((value, name) => headers.set(name, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * リクエストに返す CORS のヘッダーを作って返す。
 *
 * `Vary: Origin` と、`policy` の許可するメソッド、許可するヘッダー、キャッシュしてよい秒数を必ず入れる。
 * `policy` の `exposeHeaders` に名前があれば、クライアントに読ませるレスポンスヘッダー（`Access-Control-Expose-Headers`）も入れる。
 * `allowedOrigin()` がリクエストの `Origin` を許可すれば、`Access-Control-Allow-Origin` も入れる。
 */
function corsHeaders(request: Request, policy: CorsPolicy): Headers {
  const headers = new Headers();
  const origin = allowedOrigin(request.headers.get('Origin'), policy.origins);
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Methods', policy.allowMethods.join(','));
  headers.set('Access-Control-Allow-Headers', policy.allowHeaders.join(','));
  if (policy.exposeHeaders !== undefined && policy.exposeHeaders.length > 0) {
    headers.set('Access-Control-Expose-Headers', policy.exposeHeaders.join(','));
  }
  headers.set('Access-Control-Max-Age', String(policy.maxAge));
  return headers;
}

/**
 * `Access-Control-Allow-Origin` に入れる値を返す。
 *
 * `allowed` が一つの文字列（`*` か一つのオリジン）なら、リクエストの `Origin` にかかわらずその文字列を返す。
 * 配列なら、リクエストの `Origin` が含まれるときだけその値を返し、それ以外は `undefined` を返す（ヘッダーを付けない）。
 */
function allowedOrigin(
  requestOrigin: string | null,
  allowed: string | readonly string[],
): string | undefined {
  if (typeof allowed === 'string') return allowed;
  if (requestOrigin && allowed.includes(requestOrigin)) return requestOrigin;
  return undefined;
}

/**
 * ステップが返した応答の記述を、Route Handler のレスポンスにして返す。
 *
 * 記述のヘッダーを付けてから、Route Handler が持つ `responseHeaders` を付ける。
 * 同じ名前のヘッダーは、大文字と小文字の違いを問わず `responseHeaders` の値になる。
 * 本文は、`text` があればそのまま、`body` があれば JSON にし、どちらもなければ本文なしにする。
 * Hono、Express、Fastify の OP で同じことをするのは、endpoints/handler.ts の `sendResponse()` である。
 */
export function toResponse(response: EndpointResponse, responseHeaders: ResponseHeaders = {}): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(responseHeaders)) {
    headers.set(name, value);
  }
  if (response.text !== undefined) return new Response(response.text, { status: response.status, headers });
  if (response.body !== undefined) return Response.json(response.body, { status: response.status, headers });
  return new Response(null, { status: response.status, headers });
}

/**
 * The error_description of the server_error the OP answers while the signing
 * keys cannot be loaded: in the 503 of a Route Handler
 * (signingKeysUnavailable()), and on the error screen a page renders instead.
 */
export const SIGNING_KEYS_UNAVAILABLE_DESCRIPTION = 'Failed to load signing key';

/**
 * 署名鍵を使えないときの 503 のエラーレスポンスを返す。
 *
 * ボディは `server_error` のエラーの JSON である。
 * 署名鍵を読み込めないとき（鍵のプロバイダの障害など）と、読み込んだ鍵の集合が OP の署名に使えないときに使う。
 */
export function signingKeysUnavailable(): Response {
  return Response.json(
    { error: 'server_error', error_description: SIGNING_KEYS_UNAVAILABLE_DESCRIPTION },
    { status: 503 },
  );
}

/**
 * `Authorization` ヘッダの値から Bearer のトークンを返す。
 *
 * スキームは大文字と小文字を区別せずに照合し（RFC 7235 §2.1）、スキームの後ろの空白はいくつあってもすべて飛ばす（`"Bearer" 1*SP b64token`）。
 * トークンの値は変えずにそのまま返す。
 * Bearer 以外のスキームや、トークンの無い値には空文字を返す。
 *
 * @spec RFC 6750 §2.1
 */
export function readBearerToken(authorizationHeader: string): string {
  return /^Bearer +(.*)$/i.exec(authorizationHeader)?.[1] ?? '';
}

/**
 * ボディが URL エンコードのフォームなら true を返す。
 *
 * `Content-Type` のメディアタイプが `application/x-www-form-urlencoded` であるかを確かめる。
 * メディアタイプは大文字と小文字を区別せず、`; charset=UTF-8` のようなパラメータが付くこともあるので、小文字にしてパラメータを除いてから比べる（RFC 9110 §8.3.1）。
 */
export function isFormUrlEncoded(request: Request): boolean {
  const [mediaType = ''] = (request.headers.get('Content-Type') ?? '').toLowerCase().split(';');
  return mediaType.trim() === 'application/x-www-form-urlencoded';
}

/** Request parameters, and the first name that was repeated (if any). */
export interface UniqueParams {
  params: Record<string, string>;
  duplicateKey?: string;
}

/**
 * パラメータを集め、名前の重複があればその名前も返す。
 *
 * 最初に重複した名前で集めるのをやめ、それまでに集めたパラメータと、その名前（`duplicateKey`）を返す。
 * OAuth のリクエストでは、同じ名前のパラメータを繰り返してはならない（RFC 6749 §3.1、§3.2）。
 */
export function uniqueParams(searchParams: URLSearchParams): UniqueParams {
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
 * フォームの POST のフィールドを読み取って返す。
 *
 * URL エンコードと `multipart/form-data` のボディを読む。
 * どちらでもないボディには空の `FormData` を返すので、どのフィールドもないものとして扱われる。
 */
export async function readFormFields(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}

/**
 * エラーをクエリに入れたエラー画面のパスを返す。
 *
 * 返すのは OP のエラー画面（`app/oidc-error`）の `/oidc-error?error=…` の形のパスで、`errorDescription` があれば `error_description` も入れる。
 * クライアントへ返さずに OP にとどめるエラーに使い、ページとサーバーアクションは `redirect()` でブラウザをこのパスへ移す。
 */
export function errorPagePath(error: string, errorDescription?: string): string {
  const query = new URLSearchParams({ error });
  if (errorDescription) query.set('error_description', errorDescription);
  return '/oidc-error?' + query.toString();
}

/**
 * OP のエラー画面へ 303 でリダイレクトする。
 *
 * ルートハンドラから使う。
 * 303 なので、POST のあとでもブラウザはエラー画面を GET で取得する。
 * URL は設定の `issuer` の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。
 */
export function redirectToErrorPage(error: string, errorDescription?: string): Response {
  return NextResponse.redirect(new URL(errorPagePath(error, errorDescription), config.issuer), 303);
}

/**
 * ステップが返した画面のエラーで、OP のエラー画面へ 303 でリダイレクトする。
 *
 * エラーコードにはエラーの `code` を使い、説明には `errorDescription` を、なければ `error`（メッセージ）を使う。
 * ログインのステップが返すエラー（`LoginError`）のように、クライアントへ返さずに OP にとどめるエラーに使う。
 */
export function redirectToErrorPageFor(error: { code: string; error: string; errorDescription?: string }): Response {
  return redirectToErrorPage(error.code, error.errorDescription ?? error.error);
}

/**
 * `location` へリダイレクトし、Cookie を設定する。
 *
 * ステータスコードは `status` で、渡さなければ 303 である。
 * `cookies` の値ごとに `Set-Cookie` ヘッダーを一つ付ける。
 */
export function redirectWithCookies(location: URL, cookies: readonly string[], status = 303): Response {
  const response = NextResponse.redirect(location, status);
  for (const cookie of cookies) {
    response.headers.append('Set-Cookie', cookie);
  }
  return response;
}

/**
 * 認可レスポンスでクライアントに応答する。
 *
 * リダイレクト（`method: 'redirect'`）なら、パラメータを含む `location` へ 302 でリダイレクトする。
 * `form_post` なら、ブラウザにパラメータをリダイレクト URI へ POST させる HTML のフォーム（html.ts の `formPostPage()`）で応答する。
 * どちらにも、`cookies` の値ごとに `Set-Cookie` ヘッダーを付ける。
 */
export function respondToClient(response: AuthorizationResponse, cookies: readonly string[] = []): Response {
  const answer =
    response.method === 'redirect'
      ? NextResponse.redirect(response.location, 302)
      : formPostPage(response.action, response.fields);
  for (const cookie of cookies) {
    answer.headers.append('Set-Cookie', cookie);
  }
  return answer;
}
