import type { ClaimsParameter, SigningKey, UserClaims } from '@maronn-openid-connect/core';
import type { webcrypto } from 'node:crypto';

export type Fapi2PublicKey = webcrypto.JsonWebKey & { kid?: string };
export type Fapi2Algorithm = 'ES256' | 'PS256' | 'EdDSA';
export type Fapi2Grant = 'authorization_code' | 'refresh_token' | 'client_credentials';

/** 前段が同一の TLS 接続で検証したリーフ証明書。DER は PEM の本文を base64 復号した値。 */
export interface VerifiedClientCertificate {
  der: Uint8Array;
  /** RFC 8705 §2.1 のクライアントを照合する場合は前段が確定した DN も渡す。 */
  subjectDn?: string;
}

export interface Fapi2Client {
  clientId: string;
  authentication:
    | { method: 'tls_client_auth'; subjectDn: string }
    | { method: 'private_key_jwt'; keys: readonly Fapi2PublicKey[] };
  senderConstraint: 'mtls' | 'dpop';
  grantTypes: readonly Fapi2Grant[];
  scopes: readonly string[];
  redirectUris?: readonly string[];
  /** この登録があるクライアントの PAR では必ず JAR を検証する。 */
  requestObjectKeys?: readonly Fapi2PublicKey[];
  /** 平文へのフォールバックを許さず JARM を要求する。 */
  requireJarm?: boolean;
  /** UserInfo 以外の保護対象リソースの識別子。 */
  resource?: string;
  /** この RS が introspect できる resource の識別子。 */
  introspectionAudience?: string;
}

export interface Fapi2Authorization {
  clientId: string;
  redirectUri: string;
  scope: string[];
  nonce?: string;
  state?: string;
  prompt?: string[];
  maxAge?: number;
  acrValues?: string;
  claims?: ClaimsParameter;
  challenge: string;
  jkt?: string;
}

export interface Fapi2Identity {
  /** 利用者がこのクライアントへの提供に同意した属性だけを渡す。 */
  user: UserClaims;
  authTime: number;
  acr?: string;
  amr?: string[];
}

export type Fapi2Decision = Fapi2Identity | {
  error: 'access_denied' | 'login_required' | 'consent_required' | 'interaction_required';
};

/** 共有ストアの時刻は Unix 秒。add と take は複数プロセス間でも原子的に実装する。 */
export interface Fapi2Store {
  add(key: string, value: string, expiresAt: number): Promise<boolean>;
  get(key: string): Promise<string | undefined>;
  take(key: string): Promise<string | undefined>;
}

export interface Fapi2Options {
  issuer: string;
  /** 別ホストで mTLS を終端する場合の HTTPS ベース URL。 */
  mtlsBaseUrl?: string;
  signingKey: SigningKey;
  clients: readonly Fapi2Client[];
  /** 利用者の同意が得られたときに返せる標準属性。 */
  supportedClaims?: readonly (keyof UserClaims)[];
  store: Fapi2Store;
  /**
   * OP 側でログインと同意を確認して結果を返す。画面を返すときは Response を返す。
   * 再開時は同じ認可 URL で呼び直す。セッションと CSRF の検証はここで行う。
   */
  authorize(request: Request, authorization: Fapi2Authorization): Promise<Fapi2Decision | Response>;
}

export type Confirmation = { jkt: string } | { 'x5t#S256': string };

export interface Fapi2Access {
  client_id: string;
  scope: string;
  sub?: string;
  aud?: string;
  iat: number;
  exp: number;
  cnf: Confirmation;
  token_type: 'Bearer' | 'DPoP';
}

export interface Fapi2Provider {
  handleRequest(request: Request, certificate?: VerifiedClientCertificate): Promise<Response>;
  /** RS で認可を確認する。拒否時はそのまま返せる HTTP エラーを返す。 */
  verifyAccessToken(
    request: Request,
    resource: string,
    requiredScopes: readonly string[],
    certificate?: VerifiedClientCertificate,
  ): Promise<Fapi2Access | Response>;
}

export interface Context extends Fapi2Options {
  alg: Fapi2Algorithm;
  jwk: Fapi2PublicKey;
}

export interface Grant {
  family?: string;
  clientId: string;
  scope: string[];
  identity?: Fapi2Identity;
  claims?: ClaimsParameter;
  nonce?: string;
}

export interface Code extends Grant {
  challenge: string;
  redirectUri: string;
  jkt?: string;
}

export interface AccessRecord {
  family?: string;
  access: Fapi2Access;
  userInfo?: UserClaims;
}
