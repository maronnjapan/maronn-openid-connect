import { CLIENT_ASSERTION_TYPE_JWT_BEARER, validateClientAssertionClaims } from '@maronn-openid-connect/core';
import type { Confirmation, Context, Fapi2Client, Fapi2PublicKey, VerifiedClientCertificate } from './types.js';
import { digest, fapi2JwkThumbprint, unpack, verifySignature } from './jose.js';
import { firstUse, now } from './store.js';
import { ProtocolError, requireValid } from './http.js';

/** nginx の $ssl_client_escaped_cert など、検証成功が別途保証された PEM を DER に戻す。 */
export function verifiedCertificateFromPem(pem: string, subjectDn?: string): VerifiedClientCertificate {
  const match = /^-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----$/.exec(pem.trim());
  if (!match) throw new Error('Expected a single verified leaf certificate');
  const der = Uint8Array.from(atob(match[1]!), char => char.charCodeAt(0));
  if (!der.length) throw new Error('Empty certificate');
  return { der, subjectDn };
}

/** RFC 8705 §3.1 の証明書バインディングを作る。ヘッダーは直接参照しない。 */
export async function certificateBinding(certificate?: VerifiedClientCertificate): Promise<{ 'x5t#S256': string }> {
  requireValid(certificate?.der?.byteLength);
  return { 'x5t#S256': await digest(certificate.der) };
}

/** 登録された認証方法だけを使用し、private_key_jwt の aud は issuer の文字列だけに制限する。 */
async function verifiedClient(
  ctx: Context, params: Record<string, string>, certificate?: VerifiedClientCertificate,
): Promise<{ client: Fapi2Client; assertion?: { jti: string; expiresAt: number } }> {
  try {
    const assertion = params.client_assertion === undefined ? undefined : unpack(params.client_assertion);
    const clientId = params.client_id ?? assertion?.claims.sub;
    const client = ctx.clients.find(candidate => candidate.clientId === clientId);
    requireValid(client);
    const auth = client.authentication;
    if (auth.method === 'tls_client_auth') {
      requireValid(!assertion && !('client_assertion_type' in params));
      requireValid(certificate?.der?.byteLength && certificate.subjectDn === auth.subjectDn);
    } else {
      requireValid(assertion && params.client_assertion_type === CLIENT_ASSERTION_TYPE_JWT_BEARER);
      const { header, claims } = assertion;
      requireValid(!('jwk' in header) && (header.typ === undefined || header.typ === 'JWT'));
      requireValid(claims.aud === ctx.issuer && !('response_type' in claims));
      await verifySignature(assertion, auth.keys);
      const time = now();
      const { jti } = validateClientAssertionClaims(claims, {
        clientId: client.clientId, audiences: [ctx.issuer], now: time, leewaySeconds: 10,
      });
      const exp = claims.exp as number;
      requireValid(exp > time && exp <= time + 3600);
      return { client, assertion: { jti, expiresAt: Math.ceil(exp) } };
    }
    return { client };
  } catch {
    throw new ProtocolError('invalid_client', 401);
  }
}

/** クライアントの認証後に jti を記録し、重複時だけ認証エラーにする。 */
export async function authenticate(
  ctx: Context, params: Record<string, string>, certificate?: VerifiedClientCertificate,
): Promise<Fapi2Client> {
  const { client, assertion } = await verifiedClient(ctx, params, certificate);
  if (assertion) {
    requireValid(await firstUse(ctx, 'assertion', client.clientId, assertion.jti, assertion.expiresAt), 'invalid_client');
  }
  return client;
}

/** RFC 9449 §4.3 / §7.1 の署名・宛先・時刻と、リソース利用時の ath を照合する。 */
async function verifiedProof(request: Request, accessToken?: string) {
  try {
    const proof = request.headers.get('dpop');
    requireValid(proof);
    const jwt = unpack(proof);
    const { header, claims } = jwt;
    requireValid(typeof header.typ === 'string' && header.typ.toLowerCase() === 'dpop+jwt');
    const key = header.jwk as Fapi2PublicKey;
    requireValid(key && typeof key === 'object');
    await verifySignature(jwt, [key]);
    const jkt = await fapi2JwkThumbprint(key);
    const { htm, htu, iat, jti, nbf, exp, ath } = claims;
    const time = now();
    requireValid(typeof jti === 'string' && jti.length > 0);
    requireValid(typeof iat === 'number' && iat >= time - 60 && iat <= time + 10);
    requireValid(nbf === undefined || (typeof nbf === 'number' && Number.isFinite(nbf) && nbf <= time + 10));
    requireValid(exp === undefined || (typeof exp === 'number' && Number.isFinite(exp) && exp > time));
    const url = new URL(request.url);
    // RFC 9449 §4.3 (9) は両方の URL から query と fragment を除いて比較する。
    requireValid(typeof htu === 'string' && !/[\s\\]/.test(htu));
    const target = new URL(htu);
    requireValid(url.protocol === 'https:' && htm === request.method && !target.username && !target.password);
    requireValid(target.origin === url.origin && target.pathname === url.pathname);
    if (accessToken !== undefined) requireValid(ath === await digest(accessToken));
    return { jkt, jti, expiresAt: Math.ceil(iat) + 61 };
  } catch {
    throw new ProtocolError('invalid_dpop_proof');
  }
}

/** 検証した proof の初回使用を記録できた場合にだけ、鍵の thumbprint を返す。 */
export async function verifyProof(ctx: Context, request: Request, accessToken?: string): Promise<string> {
  const { jkt, jti, expiresAt } = await verifiedProof(request, accessToken);
  requireValid(await firstUse(ctx, 'proof', jkt, jti, expiresAt), 'invalid_dpop_proof');
  return jkt;
}

/** クライアント認証とは独立に、今回発行するトークンの送信者を決める。 */
export async function sender(
  ctx: Context, client: Fapi2Client, request: Request, certificate?: VerifiedClientCertificate,
): Promise<Confirmation> {
  if (client.senderConstraint === 'dpop') return { jkt: await verifyProof(ctx, request) };
  requireValid(!request.headers.has('dpop'));
  return certificateBinding(certificate);
}
