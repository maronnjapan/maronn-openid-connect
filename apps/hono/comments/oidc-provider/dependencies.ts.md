## BaseProviderDependencies.outboundFetch

The fetch for URLs a client registered or sent; undefined uses globalThis.fetch.

## BaseProviderDependencies.acrResolver

acr / amr of the tokens (OIDC Core 1.0 §2 / §3.1.2.1). Absent when the
application passed none: the tokens then carry the most preferred
requested acr value, without amr.

## BaseProviderDependencies.jwksProvider

The JWK Set that verifies id_token_hint (OIDC Core 1.0 §3.1.2.2).
undefined uses the ID Token signing keys of the OP (id-token-hint-jwks.ts).
