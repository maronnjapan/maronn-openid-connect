/**
 * core: the processing the specifications decide (parsing and validating the
 * requests, issuing and verifying the tokens, the keys, discovery), which the
 * endpoints of this app import from here.
 *
 * This app holds no copy of core. Its files sit in the Hono app, at
 * apps/hono/src/oidc-provider/core/, and this file re-exports them, so both
 * apps run the same code. `maronn-oidc generate` writes those files here, in
 * place of this file: the generated code has core in _oidc-provider/core/.
 *
 * The files of core import one another without extensions: Turbopack, which
 * builds this app, does not resolve `./x.js` to `x.ts`.
 */
export * from '../../../../../hono/src/oidc-provider/core';
