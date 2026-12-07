import { defineFeature } from '../feature';
import { dpopConfigDefaults, dpopSigningAlgsOf } from './config';

/**
 * EXTENSION (dpop) — OAuth 2.0 Demonstrating Proof of Possession (RFC 9449).
 * The token endpoint checks the DPoP proof of a request (the
 * [verify-dpop-proof] block of token/route.ts, which calls
 * ./steps/verify-dpop-proof.ts) and
 * binds the access token it issues, and the refresh token of a public client,
 * to the key of the proof (cnf.jkt, token_type DPoP); the
 * [validate-dpop-grant-binding] block after it lets a code or refresh token
 * bound to a key be used only with a proof of that key. A request without a
 * DPoP header gets Bearer tokens, unless its client is registered with
 * dpopBoundAccessTokens (dpop_bound_access_tokens, ./config.ts): the
 * [verify-dpop-proof] block rejects it then. The UserInfo endpoint takes a
 * token presented with the DPoP scheme and its proof (the
 * [read-dpop-access-token] block of userinfo/route.ts, which calls
 * ./steps/read-dpop-access-token.ts) and lets a bound token be used only with
 * a proof of its key, never as a Bearer token ([verify-dpop-access-token],
 * ./steps/verify-dpop-access-token.ts). The authorization
 * endpoint reads the dpop_jkt of a request (the [validate-dpop-jkt] block of
 * authorize/route.ts, which calls ./steps/validate-dpop-jkt.ts) and binds the
 * code issued for it to that key.
 * With par, the PAR endpoint checks the DPoP proof of a pushed request (the
 * [bind-pushed-dpop-key] block of (par)/par/route.ts, which calls
 * ./steps/bind-pushed-dpop-key.ts) and pushes the request with the key of
 * the proof as its dpop_jkt.
 * With dynamic-client-registration, the client registration endpoint
 * registers dpop_bound_access_tokens (the [validate-dpop-client-metadata]
 * block of (dynamic-client-registration)/register/route.ts, which calls
 * ./steps/validate-dpop-client-metadata.ts), which the [verify-dpop-proof]
 * block reads from the registered metadata.
 * With dpopNonceRequiredAtAuthorizationServer (./config.ts; the environment
 * variable OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1), the
 * [require-dpop-nonce] block of token/route.ts and the
 * [require-pushed-dpop-nonce] block of (par)/par/route.ts, before client
 * authentication (./steps/require-dpop-nonce.ts and
 * ./steps/require-pushed-dpop-nonce.ts, which call ./server-nonce.ts),
 * give every response from then on to a request with a DPoP header a new
 * nonce of the authorization server (DPoP-Nonce), except the 400
 * invalid_dpop_proof for a DPoP header with two values, an empty value or
 * whitespace, and reject a proof without a nonce it recently provided
 * (use_dpop_nonce). With dpopNonceRequiredAtResourceServer (the environment
 * variable OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1), the
 * [read-dpop-access-token] block of userinfo/route.ts gives every response
 * from then on to a request presented with the DPoP scheme a new nonce of the
 * protected resource and rejects a proof without a nonce it recently provided
 * (./steps/read-dpop-access-token.ts, which calls ./server-nonce.ts). At all
 * three endpoints,
 * when the nonce secret is shorter than 32 bytes, a response that would
 * carry a nonce becomes a 500 without one.
 * The checks it calls are the modules of this directory (proof.ts, with
 * jwk.ts and htu.ts, binding.ts and resource.ts), to be changed here when the
 * policy changes. proof.ts also checks the nonce of a proof (nonce.ts) for
 * an endpoint that passes the server whose nonce it requires. The feature
 * adds the defaults of the DPoP settings (dpopConfigDefaults of ./config.ts)
 * to the defaults of ProviderConfig, adds the secret of the DPoP nonces (the
 * environment variable OIDC_DPOP_NONCE_SECRET) to the dependencies
 * (dependencies.ts), advertises the algs of the checks in discovery and lets
 * browsers send the DPoP header and read the DPoP-Nonce header.
 *
 * This file and config.ts are loaded with the feature list (enabled.ts),
 * which provider.ts, config.ts and http.ts import, so they import neither
 * provider.ts nor http.ts. The same holds for the modules config.ts imports
 * (jwk.ts, base64url.ts and errors.ts). The steps of the token, UserInfo
 * and PAR endpoints (steps/) take the dependencies, as server-nonce.ts does,
 * and import server-nonce.ts and error-responses.ts: none of them imports
 * provider.ts or http.ts, and no file the feature list loads imports them:
 * token/route.ts, userinfo/route.ts and (par)/par/route.ts do. proof.ts
 * takes the dependencies and imports neither. nonce.ts imports base64url.ts
 * only; only proof.ts and server-nonce.ts import it. Nor does
 * steps/validate-dpop-client-metadata.ts import provider.ts or http.ts; only
 * the Route Handler of client registration imports it
 * ((dynamic-client-registration)/register/route.ts; its endpoint.ts names the
 * step by id).
 */
export const dpop = defineFeature({
  id: 'dpop',
  config: {
    ...dpopConfigDefaults,
    // RFC 9449 §8: OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1 makes the
    // token and PAR endpoints require a nonce of the authorization server in
    // every DPoP proof.
    dpopNonceRequiredAtAuthorizationServer: process.env.OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER === '1',
    // RFC 9449 §9: OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1 makes the
    // UserInfo endpoint require a nonce of the protected resource in every
    // DPoP proof.
    dpopNonceRequiredAtResourceServer: process.env.OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER === '1',
  },
  // RFC 9449 §5.1: the algs the checks accept for DPoP proofs, which signals
  // support for DPoP. Left out when none of the configured algs is verifiable,
  // since an empty list would signal support with no usable alg.
  discovery: (_issuer, config) => {
    const algs = dpopSigningAlgsOf(config);
    return algs.length === 0 ? {} : { dpop_signing_alg_values_supported: [...algs] };
  },
  // A browser-based client sends its proof in the DPoP header (RFC 9449 §4.1),
  // reads the challenges of a failure in WWW-Authenticate (RFC 9449 §7.1) and
  // the nonce to put in its next proof in DPoP-Nonce (RFC 9449 §8 / §9).
  cors: { allowHeaders: ['DPoP'], exposeHeaders: ['WWW-Authenticate', 'DPoP-Nonce'] },
  // RFC 9449 §8 / §9: the secret the nonces are signed with (HMAC-SHA256,
  // nonce.ts; dpopNonceSecret of dependencies.ts) is the environment variable
  // OIDC_DPOP_NONCE_SECRET, at least 32 bytes of UTF-8, read once, when
  // provider.ts assembles the dependencies. Give every instance of the
  // provider the same secret, so that each accepts the nonces of the others.
  // Left out, each instance makes a random key of its own (each Node.js
  // process of next start, each instance of a serverless function), which the
  // other instances and the instance after a restart do not have: only a
  // single long-lived instance accepts its nonces then.
  context: () => ({ dpopNonceSecret: process.env.OIDC_DPOP_NONCE_SECRET }),
});
