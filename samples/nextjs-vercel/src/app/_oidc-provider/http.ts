/**
 * What a Route Handler of the OP needs to answer: the response of the
 * framework, and CORS.
 *
 * - The steps return the description of a response (EndpointResponse,
 *   endpoints/response.ts) and never build a Response; toResponse() turns the
 *   description into one, with the headers the steps wrote for whatever
 *   response the request gets (responseHeaders: DPoP-Nonce, ...).
 * - CORS: the back-channel endpoints may be called from client applications in
 *   the browser; discovery and JWKS are public. Each Route Handler exports an
 *   OPTIONS handler (corsPreflight) and wraps its answers with withCors.
 * - A Route Handler answers signingKeysUnavailable() when provider.ts could
 *   not build the dependencies of the request.
 * - An error that must not reach the client ends on the OP's error page
 *   (app/oidc-error): errorPagePath() / redirectToErrorPage().
 */
import { NextResponse } from 'next/server';
import type { EndpointResponse, ResponseHeaders } from './endpoints/response';
import { features } from './features/enabled';
import { corsHeadersOf } from './features/feature';
import { corsOrigins } from './provider';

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
 * レスポンスの記述から、レスポンスを作って返す。
 *
 * ヘッダーは `responseHeaders`（途中のステップが決めたもの。`DPoP-Nonce` など）、`response.headers` の順に付けるので、同じ名前なら `response.headers` の値になる。
 * ボディは、`text` があればそのまま、なければ `body` を JSON にし、どちらもなければ空にする。
 */
export function toResponse(response: EndpointResponse, responseHeaders: ResponseHeaders = {}): Response {
  const headers = new Headers(responseHeaders);
  for (const [name, value] of Object.entries(response.headers ?? {})) {
    headers.set(name, value);
  }
  if (response.text !== undefined) {
    return new Response(response.text, { status: response.status, headers });
  }
  if (response.body === undefined) {
    return new Response(null, { status: response.status, headers });
  }
  return Response.json(response.body, { status: response.status, headers });
}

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
 * 署名鍵を使えないときの 503 のエラーレスポンスを返す。
 *
 * ボディは `server_error` のエラーの JSON である。
 * 署名鍵を読み込めないとき（鍵のプロバイダの障害など）と、読み込んだ鍵の集合が OP の署名に使えないときに使う。
 */
export function signingKeysUnavailable(): Response {
  return Response.json(
    { error: 'server_error', error_description: 'Failed to load signing key' },
    { status: 503 },
  );
}

/**
 * エラーをクエリに入れたエラー画面のパスを返す。
 *
 * 返すのは OP のエラー画面（`app/oidc-error`）の `/oidc-error?error=…` の形のパスで、`errorDescription` があれば `error_description` も入れる。
 * クライアントへ返さずに OP にとどめるエラーに使い、ページは `redirect()` でブラウザをこのパスへ移す。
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
 * URL は `issuer`（設定の `issuer`）の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。
 * `cookies` の値ごとに `Set-Cookie` ヘッダーを一つ付ける。
 */
export function redirectToErrorPage(
  issuer: string,
  error: string,
  errorDescription?: string,
  cookies: readonly string[] = [],
): Response {
  const response = NextResponse.redirect(new URL(errorPagePath(error, errorDescription), issuer), 303);
  for (const cookie of cookies) {
    response.headers.append('Set-Cookie', cookie);
  }
  return response;
}
