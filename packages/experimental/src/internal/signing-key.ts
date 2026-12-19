/**
 * core の `signing-key.ts` から、experimental の関数の引数と戻り値の型を、同じ形で写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

export interface SigningKey {
  privateKey: CryptoKey;
  publicJwk: JsonWebKey;
  keyId: string;
}
