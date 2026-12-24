export interface SigningKey {
  privateKey: CryptoKey;
  publicJwk: JsonWebKey;
  keyId: string;
}
