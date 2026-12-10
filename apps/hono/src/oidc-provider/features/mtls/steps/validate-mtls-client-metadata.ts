import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'validate-mtls-client-metadata',
  endpoint: 'register',
  feature: 'mtls',
  kind: 'validate',
  label: 'mTLS のクライアントメタデータを検証して登録する',
  spec: 'RFC 8705 §3.4 / RFC 7591 §2',
  function: 'registerMtlsClientMetadata',
  consumes: ['metadata', 'client', 'dpopClient'],
  optional: ['dpopClient'],
  produces: ['mtlsClient', 'mtlsRejection'],
  removable: false,
  after: ['validate-metadata', 'validate-dpop-client-metadata'],
  before: ['store-client'],
});

/** What registerMtlsClientMetadata() decided. */
export interface MtlsClientRegistration<Client> {
  /** The client to register, with tls_client_certificate_bound_access_tokens among its registered metadata. */
  mtlsClient?: Client;
  /** The error response to answer with when the metadata of mutual TLS is not registrable. */
  mtlsRejection?: EndpointResponse;
}

/**
 * 登録するクライアントのメタデータに `tls_client_certificate_bound_access_tokens` を入れて返す。
 *
 * `tls_client_certificate_bound_access_tokens` は、クライアントが証明書束縛のアクセストークンを使うかを示す真偽値のクライアントメタデータで、省略したときは `false` である（RFC 8705 §3.4）。
 * リクエストのメタデータ（`metadata`。ソフトウェアステートメントを適用したもの）の値を検証し、省略していれば `false` にして、`client.metadata` に `tls_client_certificate_bound_access_tokens` の名前で入れたクライアントを `mtlsClient` に入れて返す。
 * 登録エンドポイントは、このクライアントを保存し、201 のレスポンスで登録したメタデータとして返す（RFC 7591 §3.2.1）。
 * 保存したクライアントは `registrationMetadata` にこの値を持つので、トークンエンドポイントの `tlsClientCertificateBoundAccessTokensOf()` が読む。
 *
 * `client` には、前のブロック（DPoP の機能）が登録するメタデータを足したクライアントを渡す。
 * 前のステップが `tls_client_certificate_bound_access_tokens` を登録していれば（動的クライアント登録の設定の `customClientMetadata` にこの名前の検証関数を置いたとき）、リクエストの値の代わりにその値を検証する。
 * `client` も `metadata` も書き換えない。
 *
 * 次の登録は受け付けず、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の 400 の `invalid_client_metadata`（キャッシュを禁止した JSON）のレスポンスの記述を `mtlsRejection` に入れて返す。
 * - `tls_client_certificate_bound_access_tokens` が真偽値でない（文字列の `"true"`、`null` など）。
 * - `tls_client_certificate_bound_access_tokens` と `dpop_bound_access_tokens` の両方が `true` である。一つのトークンに付ける束縛は一つだけで、どちらに束縛するかが決まらないためである。`dpop_bound_access_tokens` は、登録するクライアントのメタデータと、リクエストのメタデータの両方で見る。
 * 動的クライアント登録の機能のエラーの型を使わないのは、mTLS の機能がその機能なしでも生成されるためである（そのときもこのファイルは生成されるが、登録エンドポイントがないので、どこからも呼ばれない）。
 *
 * @spec RFC 8705 §3.4
 * @spec RFC 7591 §2
 * @spec RFC 7591 §3.2.2
 */
export function registerMtlsClientMetadata<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): MtlsClientRegistration<Client> {
  const value = 'tls_client_certificate_bound_access_tokens' in client.metadata
    ? client.metadata['tls_client_certificate_bound_access_tokens']
    : metadata['tls_client_certificate_bound_access_tokens'];
  if (value !== undefined && typeof value !== 'boolean') {
    return { mtlsRejection: invalidClientMetadata('tls_client_certificate_bound_access_tokens must be a boolean') };
  }
  const dpopBound = client.metadata['dpop_bound_access_tokens'] === true || metadata['dpop_bound_access_tokens'] === true;
  if (value === true && dpopBound) {
    return {
      mtlsRejection: invalidClientMetadata(
        'tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens must not both be true',
      ),
    };
  }
  return {
    mtlsClient: { ...client, metadata: { ...client.metadata, tls_client_certificate_bound_access_tokens: value ?? false } },
  };
}

/**
 * 400 の `invalid_client_metadata` のレスポンスの記述を返す。
 *
 * 動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の、キャッシュを禁止した JSON である。
 *
 * @spec RFC 7591 §3.2.2
 */
function invalidClientMetadata(description: string): EndpointResponse {
  return {
    status: 400,
    body: { error: 'invalid_client_metadata', error_description: description },
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  };
}
