import {
  applyRequestedIdTokenClaims,
  AuthorizationError,
  AuthorizationErrorCode,
  buildAccessTokenAudience,
  buildAccessTokenPayload,
  buildIdTokenPayload,
  buildImplicitResponseParameters,
  computeAtHash,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  generateIdToken,
  generateRandomString,
  resolveAcrAmr,
  responseTypeIncludes,
  returnsScopeClaimsInIdToken,
  selectPreferredAcr,
  selectRequestedAcrValues,
  selectSigningKeyByAlg,
  type AcrResolver,
  type AuthorizationResponseParams,
  type SigningKey,
  type UserClaims,
} from '../../core/index.js';
import type { ProviderConfig, RegisteredClient } from '../../config.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { loginAmrOf, type ProviderSession } from '../../session.js';

export interface ImplicitTokensInput {
  responseType: string;
  responseParams: AuthorizationResponseParams;
  session: Pick<ProviderSession, 'subject' | 'authTime' | 'loginMethods'>;
  grantedScope: string[];
  sid: string | undefined;
}

export interface ImplicitTokens {
  parameters: Record<string, string>;
  grantId: string;
}

export type IssueImplicitTokensDependencies = Pick<ProviderDependencies, 'config' | 'userClaimsResolver' | 'transactionStore' | 'signingKeys' | 'clientResolver' | 'idTokenSigningKeys' | 'acrResolver' | 'accessTokenStore'>;

export async function issueImplicitTokens(deps: IssueImplicitTokensDependencies, input: ImplicitTokensInput): Promise<ImplicitTokens> {
  const { responseType, responseParams, session, grantedScope, sid } = input;
  const config: ProviderConfig = deps.config;
  const grantId = generateRandomString(32);
  // [^implicit-flow.tokens.1]
  const issuedAt = Math.floor(Date.now() / 1000);

  const { signingKey, idTokenSigningKey } = await selectImplicitSigningKeys(deps, responseParams);
  const { acr, amr } = await resolveImplicitAcrAmr(deps, {
    subject: session.subject,
    clientId: responseParams.clientId,
    acrValues: responseParams.acrValues,
    claims: responseParams.claims,
    loginAmr: loginAmrOf(session),
  });

  // [^implicit-flow.tokens.2]
  const accessToken = responseTypeIncludes(responseType, 'token')
    ? await issueImplicitAccessToken(deps, {
      signingKey,
      subject: session.subject,
      responseParams,
      grantedScope,
      grantId,
      issuedAt,
      acr,
    })
    : undefined;

  // [^implicit-flow.tokens.3]
  const scopeClaimsInIdToken = returnsScopeClaimsInIdToken(responseType);
  const userClaims = scopeClaimsInIdToken || responseParams.claims?.id_token !== undefined
    ? ((await deps.userClaimsResolver.findUserClaims(session.subject)) as UserClaims | null) ?? undefined
    : undefined;

  const idTokenPayload = applyRequestedIdTokenClaims(
    buildIdTokenPayload({
      issuer: config.issuer,
      subject: session.subject,
      clientId: responseParams.clientId,
      scope: grantedScope,
      expiresIn: config.idTokenExpiresIn,
      issuedAt,
      atHash: accessToken === undefined ? undefined : await computeAtHash(accessToken, idTokenSigningKey.privateKey),
      nonce: responseParams.nonce,
      authTime: session.authTime,
      acr,
      amr,
      userClaims: scopeClaimsInIdToken ? userClaims : undefined,
    }),
    userClaims,
    responseParams.claims,
  );

  // [^implicit-flow.tokens.4]
  if (sid !== undefined) idTokenPayload.sid = sid;

  // [^implicit-flow.tokens.5]
  const idToken = await generateIdToken({
    payload: idTokenPayload,
    privateKey: idTokenSigningKey.privateKey,
    keyId: idTokenSigningKey.keyId,
  });

  if (responseParams.transactionId !== undefined) {
    await deps.transactionStore.recordTokenIssued?.(responseParams.transactionId);
  }

  return {
    parameters: buildImplicitResponseParameters({
      idToken,
      accessToken,
      expiresIn: accessToken === undefined ? undefined : config.accessTokenExpiresIn,
      scope: accessToken === undefined ? undefined : grantedScope,
      state: responseParams.state,
    }),
    grantId,
  };
}

export async function selectImplicitSigningKeys(
  deps: Pick<ProviderDependencies, 'signingKeys' | 'clientResolver' | 'idTokenSigningKeys'>,
  responseParams: Pick<AuthorizationResponseParams, 'clientId' | 'redirectUri' | 'state'>,
): Promise<{ signingKey: SigningKey; idTokenSigningKey: SigningKey }> {
  const signingKey: SigningKey = deps.signingKeys[0];
  const client = (await deps.clientResolver.findClient(responseParams.clientId)) as RegisteredClient | null;
  const requestedAlg = client?.idTokenSignedResponseAlg;
  try {
    const idTokenSigningKey = selectSigningKeyByAlg((deps.idTokenSigningKeys as SigningKey[] | undefined) ?? [], requestedAlg);
    return { signingKey, idTokenSigningKey };
  } catch {
    throw new AuthorizationError(
      AuthorizationErrorCode.ServerError,
      `No ID Token signing key registered for alg ${requestedAlg ?? 'RS256'}`,
      responseParams.redirectUri,
      responseParams.state,
    );
  }
}

export async function resolveImplicitAcrAmr(
  deps: Pick<ProviderDependencies, 'acrResolver'>,
  input: {
    subject: string;
    clientId: string;
    acrValues: AuthorizationResponseParams['acrValues'];
    claims: AuthorizationResponseParams['claims'];
    loginAmr: string[] | undefined;
  },
): Promise<{ acr: string | undefined; amr: string[] | undefined }> {
  const requestedAcrValues = selectRequestedAcrValues(input.acrValues, input.claims);
  const acrResolver = deps.acrResolver as AcrResolver | undefined;
  if (acrResolver !== undefined) {
    const { acr, amr } = await resolveAcrAmr({
      subject: input.subject,
      clientId: input.clientId,
      requestedAcrValues,
      loginAmr: input.loginAmr,
      acrResolver,
    });
    return { acr, amr };
  }
  return { acr: selectPreferredAcr(requestedAcrValues), amr: undefined };
}

export async function issueImplicitAccessToken(
  deps: Pick<ProviderDependencies, 'config' | 'accessTokenStore'>,
  input: {
    signingKey: SigningKey;
    subject: string;
    responseParams: AuthorizationResponseParams;
    grantedScope: string[];
    grantId: string;
    issuedAt: number;
    acr: string | undefined;
  },
): Promise<string> {
  const { signingKey, subject, responseParams, grantedScope, grantId, issuedAt, acr } = input;
  const config: ProviderConfig = deps.config;

  // [^implicit-flow.tokens.6]
  const audience = buildAccessTokenAudience({
    userInfoEndpoint: `${config.issuer}/userinfo`,
    requested: responseParams.audience,
    issuer: config.issuer,
  });
  const accessTokenPayload = buildAccessTokenPayload({
    issuer: config.issuer,
    subject,
    clientId: responseParams.clientId,
    scope: grantedScope,
    audience,
    expiresIn: config.accessTokenExpiresIn,
    issuedAt,
    acr,
  });
  const accessTokenIssuer =
    config.accessTokenFormat === 'opaque' ? createOpaqueAccessTokenIssuer() : createJwtAccessTokenIssuer();
  const accessToken = await accessTokenIssuer.issue({
    payload: accessTokenPayload,
    privateKey: signingKey.privateKey,
    keyId: signingKey.keyId,
  });

  await deps.accessTokenStore.set(accessToken, {
    sub: subject,
    clientId: responseParams.clientId,
    scope: grantedScope,
    expiresAt: issuedAt + config.accessTokenExpiresIn,
    grantId,
    iat: issuedAt,
    nbf: issuedAt,
    audience,
    issuer: config.issuer,
    jti: accessTokenPayload.jti,
    claims: responseParams.claims,
    acr,
    transactionId: responseParams.transactionId,
  });
  return accessToken;
}
