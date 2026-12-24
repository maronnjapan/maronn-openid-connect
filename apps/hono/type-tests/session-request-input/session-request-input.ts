/**
 * A type test, compiled by `pnpm typecheck` in a program of its own
 * (tsconfig.json beside this file): once an app has added a member to
 * SessionRequestInput (augment.ts), createProvider() and applyOidc() do not
 * compile without the function that takes that member out of the request.
 *
 * Every `@ts-expect-error` below fails the type check when the line under it
 * compiles, so this file is the test: nothing runs it.
 */
import { Hono } from 'hono';
import type { SigningKeyProvider } from '../../src/oidc-provider/core/index.js';
import { createProvider } from '../../src/oidc-provider/app.js';
import { applyOidc } from '../../src/oidc-provider/hono.js';
import type { ProviderRequest } from '../../src/oidc-provider/http.js';
import type { ProviderSessionResolver, SessionRequestInput } from '../../src/oidc-provider/session.js';
import './augment.js';

declare const signingKeyProvider: SigningKeyProvider;

/** デバイスの識別子を、リクエストの `X-Device-Id` ヘッダーから取り出して返す。 */
function deviceIdOf(request: ProviderRequest): { deviceId: string | null } {
  return { deviceId: request.headers['x-device-id'] ?? null };
}

// The added member reaches the resolver, next to the Cookie header.
export const sessionResolver: ProviderSessionResolver = {
  async resolve(input: SessionRequestInput) {
    const read: [string | null, string | null] = [input.cookie, input.deviceId];
    return read[0] === null && read[1] === null ? null : null;
  },
};

// Passing the function compiles, for both entry points.
export const withFunction = createProvider({ signingKeyProvider, customSessionRequestInputOf: deviceIdOf });
applyOidc(new Hono(), { signingKeyProvider, customSessionRequestInputOf: deviceIdOf });

// @ts-expect-error customSessionRequestInputOf is required once SessionRequestInput has an added member
export const withoutFunction = createProvider({ signingKeyProvider });

// @ts-expect-error applyOidc() requires it too
applyOidc(new Hono(), { signingKeyProvider });

// @ts-expect-error the function returns every added member
export const withIncompleteFunction = createProvider({ signingKeyProvider, customSessionRequestInputOf: () => ({}) });
