/**
 * EXTENSION (dpop): the DPoP nonces the endpoints of this OP require
 * (RFC 9449 §8 / §9). An endpoint of the authorization server that requires
 * them calls requireDpopNonce() after it parses the request and before it
 * authenticates the client: from then on, every response to a request whose
 * DPoP header is one value, not empty and without whitespace, carries a new
 * nonce (the DPoP-Nonce header the handler puts on every response it
 * answers with), and a proof without a nonce the server recently provided is
 * rejected. Any other DPoP header is rejected before a nonce is made, so that
 * answer carries none. It decodes the proof without checking its signature,
 * so a DPoP header that is not one well-formed DPoP proof is rejected then
 * too. The proof checks after client authentication (proof.ts) check the
 * nonce again with the signature, for the server authorizationServerNonceOf()
 * returns, at the second requireDpopNonce() accepted it (its return value),
 * so that a nonce accepted before client authentication is not rejected for
 * its age after it. The protected resource (the UserInfo endpoint) gives a
 * request presented with the DPoP scheme a new nonce with provideDpopNonce(),
 * and its proof check requires one, for the server resourceServerNonceOf()
 * returns. Both functions throw for a secret shorter than 32 bytes before
 * they put a nonce on the response.
 *
 * The Route Handlers and blocks not yet on the dependencies put the nonce on
 * the answer with setResponseHeader() of http.ts, which withCors() puts on
 * the response: requireRequestDpopNonce() takes the request for that, and
 * dpopNonceCheckedAtOf() gives the second requireRequestDpopNonce() accepted
 * the nonce of a request at. Since this file imports http.ts, only the steps
 * of the token and UserInfo endpoints (steps/) and par.ts import it (see
 * feature.ts).
 */
import type { ProviderConfig } from '../../config';
import type { ProviderDependencies } from '../../dependencies';
import type { ResponseHeaders } from '../../endpoints/response';
import { setResponseHeader } from '../../http';
import { dpopNonceKeyOf, issueDpopNonce, type DpopNonceScope, type DpopNonceServer } from './nonce';
import { decodeDpopProof, readDpopProofHeader, validateDpopProofNonce } from './proof';

/** The second requireRequestDpopNonce() accepted the nonce of each request at, kept with the request object and gone with it. */
const dpopNonceCheckedAtByRequest = new WeakMap<Request, number>();

/**
 * 設定が認可サーバーに DPoP の nonce を求めるなら、nonce を発行して確かめるサーバーの役割（`'authorization-server'`）を返す。
 *
 * 設定の `dpopNonceRequiredAtAuthorizationServer` が false なら `undefined` を返す。
 * 認可サーバーのエンドポイント（トークンエンドポイントと PAR エンドポイント）は、返った役割を {@link requireDpopNonce} と DPoP proof の検査（`DpopProofTarget.nonceServer`）に渡す。
 * `undefined` のときは、nonce を渡さず、DPoP proof の `nonce` も確かめない。
 * nonce を渡したサーバーだけが nonce を求めるので、渡した nonce の無い DPoP proof を受け付けることはない（RFC 9449 §11.3）。
 *
 * @spec RFC 9449 §8
 * @spec RFC 9449 §11.3
 */
export function authorizationServerNonceOf(
  config: Pick<ProviderConfig, 'dpopNonceRequiredAtAuthorizationServer'>,
): DpopNonceServer | undefined {
  return config.dpopNonceRequiredAtAuthorizationServer ? 'authorization-server' : undefined;
}

/**
 * 設定が保護されたリソースに DPoP の nonce を求めるなら、nonce を発行して確かめるサーバーの役割（`'resource-server'`）を返す。
 *
 * 設定の `dpopNonceRequiredAtResourceServer` が false なら `undefined` を返す。
 * 保護されたリソース（UserInfo エンドポイント）は、返った役割を {@link provideDpopNonce} と DPoP proof の検査（`DpopProofTarget.nonceServer`）に渡す。
 * `undefined` のときは、nonce を渡さず、DPoP proof の `nonce` も確かめない（RFC 9449 §11.3）。
 * 認可サーバーとは役割が違うので、認可サーバーの nonce は受け付けず、保護されたリソースの nonce は認可サーバーが受け付けない（RFC 9449 §9）。
 *
 * @spec RFC 9449 §9
 * @spec RFC 9449 §11.3
 */
export function resourceServerNonceOf(
  config: Pick<ProviderConfig, 'dpopNonceRequiredAtResourceServer'>,
): DpopNonceServer | undefined {
  return config.dpopNonceRequiredAtResourceServer ? 'resource-server' : undefined;
}

/** DPoP の nonce を発行して確かめる関数（{@link provideDpopNonce} と {@link requireDpopNonce}）が使う依存。 */
export type DpopNonceDependencies = Pick<ProviderDependencies, 'config' | 'dpopNonceSecret'>;

/**
 * このリクエストへのレスポンスに、`server` が今発行した nonce を `DPoP-Nonce` ヘッダーで一つ付ける。
 *
 * nonce は `responseHeaders` の `DPoP-Nonce` に入れる。
 * `responseHeaders` はハンドラーが持つレスポンスヘッダーで、ハンドラーは、この後でステップが返すどのレスポンス（成功もエラーも）にもそれを付ける。
 * クライアントは、拒否されたリクエストをやり直すときも、受け付けられた次のリクエストでも、この nonce を DPoP proof に入れる（RFC 9449 §8 / §8.2 / §9）。
 * nonce の鍵は依存の `dpopNonceSecret` の秘密（dpop の機能が依存を組み立てるときに入れる。features/dpop/dependencies.ts）から作る（`dpopNonceKeyOf()`）。
 *
 * @spec RFC 9449 §8.2
 * @spec RFC 9449 §9
 * @throws {Error} 秘密が 32 バイトより短いとき（設定の誤り）
 */
export async function provideDpopNonce(
  deps: DpopNonceDependencies,
  server: DpopNonceServer,
  responseHeaders: ResponseHeaders,
): Promise<void> {
  const key = await dpopNonceKeyOf(deps.dpopNonceSecret);
  responseHeaders['DPoP-Nonce'] = await issueDpopNonce(key, { server, issuer: deps.config.issuer }, Math.floor(Date.now() / 1000));
}

/**
 * `DPoP` ヘッダーのあるリクエストへのレスポンスに `server` の新しい nonce を付け、DPoP proof の `nonce` が `server` の最近発行した nonce であることを確かめて、受け付けた時刻を返す。
 *
 * `dpopHeader` はリクエストの `DPoP` ヘッダーの値である。
 * `DPoP` ヘッダーがなければ何もせず `undefined` を返す（DPoP を使わないリクエストには、nonce を渡さず、求めもしない）。
 * `DPoP` ヘッダーが一つの値（空でなく、空白もコンマも含まない）なら、`server` が今発行した nonce を `responseHeaders` の `DPoP-Nonce` に入れる（RFC 9449 §8 / §8.2）。
 * `responseHeaders` はハンドラーが持つレスポンスヘッダーで、ハンドラーは拒否するときも含め、このリクエストへのどのレスポンスにもそれを付ける。
 * クライアントは、拒否されたリクエストをやり直すときも、受け付けられた次のリクエストでも、この nonce を DPoP proof に入れる。
 * 次に、DPoP proof を署名を確かめずに分解し（`decodeDpopProof()`。JWS のコンパクト形式で、JOSE ヘッダーの `typ` が `dpop+jwt`、`alg` と `jwk` があり、`crit` が無いものだけを受け付ける）、`nonce` が無いか、`server` が `dpopNonceLifetimeSeconds` 秒の間に発行した nonce でなければ拒否する（`validateDpopProofNonce()`）。
 * 署名を確かめないので、ここを通った DPoP proof も、後の DPoP proof の検査が署名と一緒に `nonce` を確かめ直す。
 * `nonce` を受け付けたら、その時刻（Unix epoch 秒）を返す。
 * 後の検査は、その時刻で `nonce` を確かめる（`DpopProofTarget.nonceCheckedAt`）ので、ここで受け付けた `nonce` が、クライアントの認証の間に `dpopNonceLifetimeSeconds` 秒を過ぎても拒否しない。
 * nonce の鍵は依存の `dpopNonceSecret` の秘密（dpop の機能が依存を組み立てるときに入れる。features/dpop/dependencies.ts）から作る（`dpopNonceKeyOf()`）。
 *
 * @spec RFC 9449 §8
 * @spec RFC 9449 §8.2
 * @spec RFC 9449 §11.3
 * @throws {DpopError} `use_dpop_nonce`: DPoP proof の `nonce` を受け付けないとき
 * @throws {DpopError} `invalid_dpop_proof`: `DPoP` ヘッダーが一つの DPoP proof の形でないとき（複数ある、空か空白を含む、JWS のコンパクト形式でない、`typ` が `dpop+jwt` でない、`alg` か `jwk` が無い、`crit` がある）
 * @throws {Error} 秘密が 32 バイトより短いとき、設定の `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）
 */
export async function requireDpopNonce(
  deps: DpopNonceDependencies,
  dpopHeader: string | null | undefined,
  server: DpopNonceServer,
  responseHeaders: ResponseHeaders,
): Promise<number | undefined> {
  const proof = readDpopProofHeader(dpopHeader);
  if (proof === undefined) return undefined;
  const config = deps.config;
  const key = await dpopNonceKeyOf(deps.dpopNonceSecret);
  const scope: DpopNonceScope = { server, issuer: config.issuer };
  const now = Math.floor(Date.now() / 1000);
  responseHeaders['DPoP-Nonce'] = await issueDpopNonce(key, scope, now);
  const { claims } = decodeDpopProof(proof);
  await validateDpopProofNonce(claims, key, scope, { now, lifetimeSeconds: config.dpopNonceLifetimeSeconds });
  return now;
}

/**
 * `request` の `DPoP` ヘッダーの DPoP proof の `nonce` を {@link requireDpopNonce} で確かめ、次の nonce を `request` へのレスポンスに預けて、受け付けた時刻を `request` に結びつけて覚える。
 *
 * 依存を引数で受け取るように移していない Route Handler のブロック（PAR エンドポイントの、クライアントの認証の前のブロック）が使う。
 * `requireDpopNonce()` が入れた次の nonce（`DPoP-Nonce`）は、拒否するときも含め `setResponseHeader()` で設定し、Route Handler の `withCors()` が付けるので、この後でブロックが返すどのレスポンスにも付く。
 * 受け付けた時刻は、クライアントの認証の後の DPoP proof の検査が {@link dpopNonceCheckedAtOf} で読む。
 * `DPoP` ヘッダーが無ければ、何もしない。
 *
 * @spec RFC 9449 §8
 * @spec RFC 9449 §8.2
 * @spec RFC 9449 §11.3
 * @throws {DpopError} `use_dpop_nonce`: DPoP proof の `nonce` を受け付けないとき
 * @throws {DpopError} `invalid_dpop_proof`: `DPoP` ヘッダーが一つの DPoP proof の形でないとき
 * @throws {Error} 秘密が 32 バイトより短いとき、設定の `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）
 */
export async function requireRequestDpopNonce(deps: DpopNonceDependencies, request: Request, server: DpopNonceServer): Promise<void> {
  const responseHeaders: ResponseHeaders = {};
  try {
    const checkedAt = await requireDpopNonce(deps, request.headers.get('DPoP'), server, responseHeaders);
    if (checkedAt !== undefined) dpopNonceCheckedAtByRequest.set(request, checkedAt);
  } finally {
    for (const [name, value] of Object.entries(responseHeaders)) setResponseHeader(request, name, value);
  }
}

/**
 * `request` の DPoP proof の `nonce` を {@link requireRequestDpopNonce} が受け付けた時刻（Unix epoch 秒）を返す。
 *
 * 受け付けていなければ（呼ばれていない、`DPoP` ヘッダーが無い、`nonce` を拒否した）`undefined` を返す。
 * クライアントの認証の後の DPoP proof の検査は、この時刻を `DpopProofTarget.nonceCheckedAt` に渡し、認証の前と同じ時刻で `nonce` を確かめる。
 * 二つの検査の時刻が違うと、認証の前に受け付けた `nonce` を、認証の間に古くなったとして後で拒否し、そのときには `private_key_jwt` のクライアントアサーションの `jti` を消費しているので、クライアントは同じクライアントアサーションでやり直せないためである。
 * 時刻はリクエストのオブジェクトをキーにした `WeakMap` に置くので、ほかのリクエストに混ざらず、リクエストが終われば残らない。
 *
 * @spec RFC 9449 §8
 */
export function dpopNonceCheckedAtOf(request: Request): number | undefined {
  return dpopNonceCheckedAtByRequest.get(request);
}
