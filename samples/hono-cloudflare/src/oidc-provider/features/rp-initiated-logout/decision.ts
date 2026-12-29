export interface LogoutDecision {
  requiresConfirmation: boolean;
  verifiedClientId: string | null;
}

export function decideLogoutFlow(options: {
  verifiedHint: { sub: string; [key: string]: unknown } | null;
  expectedAudience: string | null;
  clientIdParam: string | undefined;
  sessionSubject: string | null;
}): LogoutDecision {
  const { verifiedHint, expectedAudience, clientIdParam, sessionSubject } = options;

  const hintValid =
    verifiedHint !== null &&
    expectedAudience !== null &&
    (clientIdParam === undefined || clientIdParam === expectedAudience);

  const verifiedClientId = hintValid ? expectedAudience : null;

  const requiresConfirmation = !(
    hintValid &&
    sessionSubject !== null &&
    verifiedHint.sub === sessionSubject
  );

  return { requiresConfirmation, verifiedClientId };
}

export interface LogoutRequestError {
  error: 'invalid_request';
  errorDescription: string;
}

export function logoutRequestErrorOf(options: {
  idTokenHintPresent: boolean;
  verifiedClientId: string | null;
  postLogoutRedirectUri: string | undefined;
  redirectTo: string | null;
}): LogoutRequestError | null {
  const { idTokenHintPresent, verifiedClientId, postLogoutRedirectUri, redirectTo } = options;

  if (idTokenHintPresent && verifiedClientId === null) {
    return { error: 'invalid_request', errorDescription: 'id_token_hint is not valid' };
  }
  if (postLogoutRedirectUri === undefined) {
    return null;
  }
  if (!idTokenHintPresent) {
    return { error: 'invalid_request', errorDescription: 'id_token_hint is missing' };
  }
  if (redirectTo === null) {
    return { error: 'invalid_request', errorDescription: 'post_logout_redirect_uri is not registered' };
  }
  return null;
}
