export const BACKCHANNEL_LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

export const LOGOUT_TOKEN_TYPE = 'logout+jwt';

export interface LogoutTokenClaims {
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
  events: { [BACKCHANNEL_LOGOUT_EVENT]: Record<string, never> };
  sub?: string;
  sid?: string;
}

export function buildLogoutTokenClaims(options: {
  issuer: string;
  clientId: string;
  subject?: string;
  sessionId?: string;
  issuedAt: number;
  expiresIn: number;
  jti: string;
}): LogoutTokenClaims {
  const { issuer, clientId, subject, sessionId, issuedAt, expiresIn, jti } = options;
  if (subject === undefined && sessionId === undefined) {
    throw new TypeError('A Logout Token needs a sub or a sid claim');
  }
  return {
    iss: issuer,
    aud: clientId,
    iat: issuedAt,
    exp: issuedAt + expiresIn,
    jti,
    events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
    ...(subject === undefined ? {} : { sub: subject }),
    ...(sessionId === undefined ? {} : { sid: sessionId }),
  };
}
