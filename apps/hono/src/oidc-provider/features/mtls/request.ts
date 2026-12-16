/**
 * The values the checks of mutual TLS read from a request, as the steps of
 * the mtls feature take them.
 *
 * A mapper only takes the values out of the Web-standard Request: it does not
 * check them, reads no dependency and never throws. readClientCertificate()
 * (certificate.ts) reads the certificate from them.
 *
 * The OP does not terminate TLS: the TLS terminating reverse proxy in front
 * of it hands the certificate of the handshake over, in the Client-Cert
 * header of RFC 9440 as generated. Where the certificate arrives another way
 * on Workers, set certificatePolicy.source to 'cloudflare' at startup.
 */
import type { CloudflareTlsClientAuth, MtlsRequestInput } from './certificate.js';

/**
 * リクエストから、`Client-Cert` ヘッダーと `DPoP` ヘッダーの値を取り出す。
 *
 * ヘッダーが無ければ、その値を `null` にする。Cloudflare の接続情報も取り出し、どちらを信頼するかは readClientCertificate が決める。
 * `Client-Cert` は、TLS 終端がハンドシェイクで受け取ったクライアント証明書を入れるヘッダーである（RFC 9440 §2.2）。
 * `DPoP` は、証明書束縛を登録したクライアントが DPoP proof を送ったかどうかを見分けるためだけに取り出す。
 *
 * @spec RFC 9440 §2.2
 */
export function mtlsRequestOf(request: Request): MtlsRequestInput {
  const { cf } = request as Request & { cf?: { tlsClientAuth?: CloudflareTlsClientAuth } };
  return {
    clientCert: request.headers.get('Client-Cert'),
    dpop: request.headers.get('DPoP'),
    cloudflare: cf?.tlsClientAuth,
  };
}
