export interface Jwk {
  kty: string;
  use: string;
  alg: string;
  kid?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
  x5c?: string[];
  d?: undefined;
  p?: undefined;
  q?: undefined;
  dp?: undefined;
  dq?: undefined;
  qi?: undefined;
}

export interface JwkSet {
  keys: Jwk[];
}
