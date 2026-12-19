/**
 * core の `jwks.ts` から、experimental の関数の引数と戻り値の型を、同じ形で写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

/**
 * JWK（JSON Web Key）の型定義
 */
export interface Jwk {
  kty: string;
  use: string;
  alg: string;
  kid?: string;
  // RSA parameters
  n?: string;
  e?: string;
  // EC parameters
  crv?: string;
  x?: string;
  y?: string;
  /**
   * X.509 の証明書のチェーン（RFC 7517 §4.7）。各要素は証明書の DER の base64（base64url ではない）で、最初の要素がこの鍵の証明書である。
   * 自己署名の証明書で認証するクライアント（`self_signed_tls_client_auth`、RFC 8705 §2.2.2）は、証明書をここに入れて登録する。
   * core は中身を解析せず、最初の証明書の鍵がほかのメンバーの鍵と同じかどうかも確かめない。
   */
  x5c?: string[];
  // Private key parameters should never be present
  d?: undefined;
  p?: undefined;
  q?: undefined;
  dp?: undefined;
  dq?: undefined;
  qi?: undefined;
}

/**
 * JWK Set（JSON Web Key Set）の型定義
 */
export interface JwkSet {
  keys: Jwk[];
}
