import { decideLogoutFlow, logoutRequestErrorOf } from '../../../decision.js';
import { extractIdTokenHintAudience, parseEndSessionRequest } from '../../../end-session-request.js';
import { resolvePostLogoutRedirect } from '../../../redirect.js';
import {
  IdTokenHintError,
  generateRandomString,
  validateIdTokenHint,
} from '../../../../../core/index.js';
import { buildClearedSessionCookie, parseSessionId } from '../../../../../cookies.js';
import { postLogoutRedirectUrisOf } from '../../../client-metadata.js';
import { buildLogoutConfirmationCookie } from '../../../cookies.js';
import type { EndSessionRequestInput, LogoutOutcome } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import { idTokenHintJwks } from '../../../../../id-token-hint-jwks.js';
import { endBrowserSession } from '../../../../../session-end.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'process-end-session-request',
  endpoint: 'logout',
  feature: 'rp-initiated-logout',
  kind: 'decide',
  label: 'id_token_hint を検証し、確認の要否を決める',
  spec: 'RP-Initiated Logout 1.0 §2 / §3 / §4',
  function: 'processEndSessionRequest',
  calls: ['clientResolver.findClient', 'browserSessionStore.get'],
  consumes: ['input'],
  produces: ['confirmation'],
  removable: false,
});

export async function processEndSessionRequest(
  deps: Pick<
    ProviderDependencies,
    'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys' | 'clientResolver' | 'outboundFetch'
  >,
  input: EndSessionRequestInput,
): Promise<LogoutOutcome> {
  const browserSessionStore = deps.browserSessionStore;
  const config = deps.config;
  // [^rp-initiated-logout.logout.process-end-session-request.1]
  const request = parseEndSessionRequest(
    new URLSearchParams(input.parameters.map(({ name, value }) => [name, value])),
  );
  // [^rp-initiated-logout.logout.process-end-session-request.2]
  let verifiedHint: { sub: string; [key: string]: unknown } | null = null;
  let expectedAudience: string | null = null;
  if (request.idTokenHint !== undefined) {
    expectedAudience = request.clientId ?? extractIdTokenHintAudience(request.idTokenHint);
    if (expectedAudience !== null) {
      try {
        const jwks = await idTokenHintJwks(deps);
        verifiedHint = await validateIdTokenHint(request.idTokenHint, {
          expectedIss: config.issuer,
          expectedAud: expectedAudience,
          jwks,
        });
      } catch (error) {
        // [^rp-initiated-logout.logout.process-end-session-request.3]
        if (!(error instanceof IdTokenHintError)) throw error;
        verifiedHint = null;
      }
    }
  }

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;

  const decision = decideLogoutFlow({
    verifiedHint,
    expectedAudience,
    clientIdParam: request.clientId,
    sessionSubject: session ? session.subject : null,
  });

  // [^rp-initiated-logout.logout.process-end-session-request.4]
  const client =
    request.postLogoutRedirectUri === undefined || decision.verifiedClientId === null
      ? null
      : await deps.clientResolver.findClient(decision.verifiedClientId);
  const redirectTo = resolvePostLogoutRedirect({
    postLogoutRedirectUri: request.postLogoutRedirectUri,
    state: request.state,
    verifiedClientId: decision.verifiedClientId,
    registeredUris: client ? postLogoutRedirectUrisOf(client) : [],
  });

  // [^rp-initiated-logout.logout.process-end-session-request.5]
  const requiresConfirmation =
    decision.requiresConfirmation || (request.postLogoutRedirectUri !== undefined && redirectTo === null);

  if (requiresConfirmation) {
    // [^rp-initiated-logout.logout.process-end-session-request.6]
    const csrfSecret = generateRandomString(32);
    const error = logoutRequestErrorOf({
      idTokenHintPresent: request.idTokenHint !== undefined,
      verifiedClientId: decision.verifiedClientId,
      postLogoutRedirectUri: request.postLogoutRedirectUri,
      redirectTo,
    });
    return {
      kind: 'confirmation',
      csrfToken: csrfSecret,
      cookies: [buildLogoutConfirmationCookie({ csrfSecret, redirectTo })],
      ...(error === null ? {} : { error }),
    };
  }

  // [^rp-initiated-logout.logout.process-end-session-request.7]
  const ended = await endBrowserSession(deps, sessionId);
  const cookies = [buildClearedSessionCookie(), ...ended.cookies];
  if (redirectTo !== null) {
    return { kind: 'redirect', location: redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
  }
  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
}
