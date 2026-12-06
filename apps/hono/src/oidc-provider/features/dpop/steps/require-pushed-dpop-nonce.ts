import type { EndpointResponse, ResponseHeaders } from '../../../endpoints/response.js';
import { step } from '../../../endpoints/step.js';
import { parEndpointRejectionOf } from '../error-responses.js';
import type { DpopProofInput } from '../proof.js';
import { authorizationServerNonceOf, requireDpopNonce, type DpopNonceDependencies } from '../server-nonce.js';

export const meta = step({
  id: 'require-pushed-dpop-nonce',
  endpoint: 'par',
  feature: 'dpop',
  kind: 'validate',
  label: 'プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す',
  spec: 'RFC 9449 §8 / §8.2 / §11.3',
  function: 'requirePushedDpopNonce',
  consumes: ['responseHeaders'],
  produces: ['dpopNonceCheckedAt', 'dpopNonceRejection'],
  removable: false,
  after: ['parse-request'],
  before: ['authenticate-client'],
});

/** What requirePushedDpopNonce() decided. */
export interface PushedDpopNonceCheck {
  /** When the nonce of the DPoP proof was accepted (Unix epoch seconds); undefined when no nonce was checked. */
  dpopNonceCheckedAt?: number;
  /** The error response to answer with when the nonce or the DPoP header was rejected. */
  dpopNonceRejection?: EndpointResponse;
}

/**
 * 設定が認可サーバーに DPoP の nonce を求めるとき、`DPoP` ヘッダーのある PAR のリクエストへのレスポンスに次の nonce を付け、DPoP proof の nonce を確かめて、受け付けた時刻を返す。
 *
 * 設定の `dpopNonceRequiredAtAuthorizationServer` が false なら何もしない（nonce を渡さず、DPoP proof の `nonce` も確かめない）。
 * true なら、`DPoP` ヘッダーが一つの値（空でなく、空白もコンマも含まない）のリクエストには、このブロックから後のどのレスポンス（201 もエラーも。秘密が 32 バイトより短いときの 500 を除く）にも認可サーバーの新しい nonce を付け、DPoP proof に `nonce` が無いか、認可サーバーが最近発行した nonce でなければ拒否する（`requireDpopNonce()`。RFC 9449 §8 / §8.2 / §11.3）。
 * nonce は、ハンドラーが持つ `responseHeaders` に `DPoP-Nonce` として入れ、縁がどのレスポンスにも付ける（endpoints/handler.ts の `sendResponse()`）。
 * `DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストは、nonce を付けずに `invalid_dpop_proof` で拒否する。
 * `nonce` を読むために DPoP proof を署名を確かめずに分解するので、`DPoP` ヘッダーが一つの DPoP proof の形でない（JWS のコンパクト形式でない、JOSE ヘッダーの `typ` が `dpop+jwt` でない、`alg` か `jwk` が無い、`crit` がある）リクエストも、ここで拒否する。
 * 認可サーバーの nonce なので、トークンエンドポイントで渡された nonce もここで使え、ここで渡された nonce もトークンエンドポイントで使える。
 * クライアントの認証の前に実行するので、nonce で拒否したリクエストのクライアントアサーション（`private_key_jwt`）の `jti` は消費しない。
 * DPoP proof の署名とほかのクレームは、クライアントの認証の後のブロック（`bindPushedDpopKey()`）が、`nonce` と一緒に確かめる。
 * そのブロックは、ここで `nonce` を受け付けた時刻（このブロックが返す `dpopNonceCheckedAt`）で `nonce` を確かめるので、ここを通った `nonce` を、クライアントの認証の間に古くなったとして拒否することはない。
 *
 * 拒否するときは、PAR のエラーと同じ形（RFC 9126 §2.3）の 400 の JSON のレスポンス（`no-cache, no-store`）の記述を `dpopNonceRejection` に入れて返す（`parEndpointRejectionOf()`）。
 * `error` は、nonce を受け付けないときは `use_dpop_nonce`、`DPoP` ヘッダーが一つの DPoP proof の形でないときは `invalid_dpop_proof` である。
 * DPoP の機能が PAR の機能なしでも生成されるので、PAR の機能のエラーの型は使わない（そのときもこのファイルは生成されるが、PAR エンドポイントがないので、どこからも呼ばれない）。
 *
 * @spec RFC 9449 §8
 * @spec RFC 9449 §8.2
 * @spec RFC 9449 §11.3
 * @spec RFC 9126 §2.3
 * @throws {Error} 秘密が 32 バイトより短いとき、設定の `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り。PAR エンドポイントは 500 の `server_error` で応答する）
 */
export async function requirePushedDpopNonce(
  deps: DpopNonceDependencies,
  input: DpopProofInput,
  responseHeaders: ResponseHeaders,
): Promise<PushedDpopNonceCheck> {
  const server = authorizationServerNonceOf(deps.config);
  if (server === undefined) return {};
  // `requireDpopNonce()` は、次の nonce（`DPoP-Nonce`）を拒否する前に `responseHeaders` に入れるので、拒否したレスポンスにも付く。
  try {
    return { dpopNonceCheckedAt: await requireDpopNonce(deps, input.proof, server, responseHeaders) };
  } catch (error) {
    const dpopNonceRejection = parEndpointRejectionOf(error);
    if (dpopNonceRejection === undefined) throw error;
    return { dpopNonceRejection };
  }
}
