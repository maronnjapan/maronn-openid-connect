import {
  applyRequestedIdTokenClaims,
  buildAuthorizationCodeData,
  buildHybridResponseParameters,
  buildIdTokenPayload,
  computeAtHash,
  computeCHash,
  generateIdToken,
  generateRandomString,
  responseTypeIncludes,
  type AuthorizationCodeData,
  type AuthorizationResponseParams,
  type SigningKey,
  type UserClaims,
} from '../../core/index.js';
import type { ProviderConfig } from '../../config.js';
import {
  issueImplicitAccessToken,
  resolveImplicitAcrAmr,
  selectImplicitSigningKeys,
} from '../implicit-flow/tokens.js';
import { confirmationRecordOf } from '../../token-binding.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { loginAmrOf, type ProviderSession } from '../../session.js';

export interface HybridTokensInput {
  responseType: string;
  responseParams: AuthorizationResponseParams;
  session: ProviderSession;
  grantedScope: string[];
  codeConfirmation?: Readonly<Record<string, string>>;
  sid: string | undefined;
}

export interface HybridTokens {
  parameters: Record<string, string>;
  grantId: string;
  authCodeData: AuthorizationCodeData;
}

export type IssueHybridTokensDependencies = Pick<ProviderDependencies, 'config' | 'signingKeys' | 'authCodeStore' | 'clientResolver' | 'idTokenSigningKeys' | 'acrResolver' | 'accessTokenStore' | 'userClaimsResolver'>;

export async function issueHybridTokens(deps: IssueHybridTokensDependencies, input: HybridTokensInput): Promise<HybridTokens> {
  const { responseType, responseParams, session, grantedScope, codeConfirmation, sid } = input;
  const config: ProviderConfig = deps.config;
  const grantId = generateRandomString(32);
  // [^hybrid-flow.tokens.1]
  const issuedAt = Math.floor(Date.now() / 1000);

  // [^hybrid-flow.tokens.2]
  const signingKey: SigningKey = deps.signingKeys[0];
  const idTokenSigningKey = responseTypeIncludes(responseType, 'id_token')
    ? (await selectImplicitSigningKeys(deps, responseParams)).idTokenSigningKey
    : undefined;
  const loginAmr = loginAmrOf(session);
  const { acr, amr } = await resolveImplicitAcrAmr(deps, {
    subject: session.subject,
    clientId: responseParams.clientId,
    acrValues: responseParams.acrValues,
    claims: responseParams.claims,
    loginAmr,
  });

  // [^hybrid-flow.tokens.3]
  const authCodeData = buildAuthorizationCodeData(
    { ...responseParams, scope: grantedScope },
    {
      code: generateRandomString(32),
      grantId,
      subject: session.subject,
      authTime: session.authTime,
      loginAmr,
      ttlSeconds: config.authorizationCodeTtl,
      now: issuedAt,
      sessionId: session.sessionId,
    },
  );
  // [^hybrid-flow.tokens.4]
  await deps.authCodeStore.set(authCodeData.code, { ...authCodeData, ...confirmationRecordOf({ cnf: codeConfirmation }) });

  // [^hybrid-flow.tokens.5]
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

  // [^hybrid-flow.tokens.6]
  const idToken = idTokenSigningKey === undefined
    ? undefined
    : await issueHybridIdToken(deps, {
      idTokenSigningKey,
      code: authCodeData.code,
      accessToken,
      subject: session.subject,
      authTime: session.authTime,
      sid,
      responseParams,
      grantedScope,
      issuedAt,
      acr,
      amr,
    });

  return {
    parameters: buildHybridResponseParameters({
      code: authCodeData.code,
      idToken,
      accessToken,
      expiresIn: accessToken === undefined ? undefined : config.accessTokenExpiresIn,
      scope: accessToken === undefined ? undefined : grantedScope,
      state: responseParams.state,
    }),
    grantId,
    authCodeData,
  };
}

export async function issueHybridIdToken(
  deps: Pick<ProviderDependencies, 'config' | 'userClaimsResolver'>,
  input: {
    idTokenSigningKey: SigningKey;
    code: string;
    accessToken: string | undefined;
    subject: string;
    authTime: number;
    sid: string | undefined;
    responseParams: AuthorizationResponseParams;
    grantedScope: string[];
    issuedAt: number;
    acr: string | undefined;
    amr: string[] | undefined;
  },
): Promise<string> {
  const { idTokenSigningKey, code, accessToken, subject, authTime, sid, responseParams, grantedScope, issuedAt, acr, amr } = input;
  const config: ProviderConfig = deps.config;

  // [^hybrid-flow.tokens.7]
  const userClaims = responseParams.claims?.id_token !== undefined
    ? ((await deps.userClaimsResolver.findUserClaims(subject)) as UserClaims | null) ?? undefined
    : undefined;

  const idTokenPayload = applyRequestedIdTokenClaims(
    buildIdTokenPayload({
      issuer: config.issuer,
      subject,
      clientId: responseParams.clientId,
      scope: grantedScope,
      expiresIn: config.idTokenExpiresIn,
      issuedAt,
      atHash: accessToken === undefined ? undefined : await computeAtHash(accessToken, idTokenSigningKey.privateKey),
      cHash: await computeCHash(code, idTokenSigningKey.privateKey),
      nonce: responseParams.nonce,
      authTime,
      acr,
      amr,
    }),
    userClaims,
    responseParams.claims,
  );

  // [^hybrid-flow.tokens.8]
  if (sid !== undefined) idTokenPayload.sid = sid;

  // [^hybrid-flow.tokens.9]
  return generateIdToken({
    payload: idTokenPayload,
    privateKey: idTokenSigningKey.privateKey,
    keyId: idTokenSigningKey.keyId,
  });
}
