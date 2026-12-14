import {
  applyRequestedClaims, applyRequestedIdTokenClaims, buildIdTokenPayload, filterClaimsByScope,
  validateCodeVerifier, verifyPkceCodeVerifier,
} from '@maronn-openid-connect/core';
import type {
  AccessRecord, Code, Confirmation, Context, Fapi2Access, Fapi2Client, Grant, VerifiedClientCertificate,
} from './types.js';
import { scopes } from './authorization.js';
import { sender } from './authenticate.js';
import { accessLifetime as lifetime, familyKey, issue, lookup, now, refreshLifetime } from './store.js';
import { ProtocolError, requireValid, respond } from './http.js';
import { sign } from './jose.js';

/** クライアント、リダイレクト先、PKCE、任意の DPoP 鍵を単回使用コードと照合する。 */
async function exchangeCode(
  ctx: Context, client: Fapi2Client, params: Record<string, string>, cnf: Confirmation,
): Promise<Grant> {
  requireValid(params.code);
  requireValid(params.code_verifier, 'invalid_grant');
  const family = await familyKey(ctx, client.clientId, params.code);
  const code = await lookup<Code>(ctx, 'code', params.code);
  if (!code) {
    // RFC 6749 §4.1.2。再使用時には同じ認可に由来する更新後のトークンも失効させる。
    await ctx.store.take(family);
    throw new ProtocolError('invalid_grant');
  }
  requireValid(code.clientId === client.clientId && params.redirect_uri === code.redirectUri, 'invalid_grant');
  requireValid(!code.jkt || ('jkt' in cnf && code.jkt === cnf.jkt), 'invalid_grant');
  try {
    validateCodeVerifier(params.code_verifier);
    await verifyPkceCodeVerifier(params.code_verifier, code.challenge, 'S256');
  } catch {
    throw new ProtocolError('invalid_grant');
  }
  if (!await lookup<Code>(ctx, 'code', params.code, true)) {
    await ctx.store.take(family);
    throw new ProtocolError('invalid_grant');
  }
  const { clientId, identity, scope, claims, nonce } = code;
  return { family, clientId, identity, scope, claims, nonce };
}

/** confidential client の再認証後に元の付与範囲内で更新する。refresh token はローテーションしない。 */
async function refresh(ctx: Context, client: Fapi2Client, params: Record<string, string>): Promise<Grant> {
  requireValid(params.refresh_token);
  const grant = await lookup<Grant>(ctx, 'refresh', params.refresh_token);
  requireValid(grant && grant.clientId === client.clientId, 'invalid_grant');
  const scope = params.scope === undefined ? grant.scope : scopes(params.scope, grant.scope);
  return { ...grant, scope };
}

/** 利用者のいない Client Credentials には OIDC とオフラインアクセスを付与しない。 */
function clientCredentials(client: Fapi2Client, requested?: string): Grant {
  const allowed = client.scopes.filter(s => !['openid', 'offline_access'].includes(s));
  const scope = scopes(requested ?? allowed.join(' '), allowed);
  return { clientId: client.clientId, scope };
}

/** OIDC の場合に、許可されたクレームだけを持つ署名済み ID Token を発行する。 */
async function idToken(ctx: Context, grant: Grant): Promise<string | undefined> {
  const { identity, scope, nonce, clientId, claims } = grant;
  if (!identity || !scope.includes('openid')) return;
  const payload = buildIdTokenPayload({
    issuer: ctx.issuer, subject: identity.user.sub, clientId, scope,
    nonce, authTime: identity.authTime, acr: identity.acr, amr: identity.amr, expiresIn: lifetime,
  });
  return sign(ctx, applyRequestedIdTokenClaims(payload, identity.user, claims));
}

/** 全 grant 共通で cnf と有効期限を保存し、opaque access token を返す。 */
async function createAccess(ctx: Context, client: Fapi2Client, grant: Grant, cnf: Confirmation): Promise<{ access: Fapi2Access; value: string }> {
  const { scope, identity, claims } = grant;
  const iat = now();
  const access: Fapi2Access = {
    client_id: client.clientId, sub: identity?.user.sub, aud: client.resource, scope: scope.join(' '),
    cnf, iat, exp: iat + lifetime, token_type: 'jkt' in cnf ? 'DPoP' : 'Bearer',
  };
  const record: AccessRecord = { access, family: grant.family };
  if (identity && scope.includes('openid')) {
    record.userInfo = applyRequestedClaims(filterClaimsByScope(identity.user, scope), identity.user, claims);
  }
  return { access, value: await issue(ctx, 'access', record, access.exp) };
}

/** 登録済みの三つの grant に限定し、送信者の証明がない場合は一切発行しない。 */
export async function token(
  ctx: Context, client: Fapi2Client, request: Request, params: Record<string, string>, certificate?: VerifiedClientCertificate,
): Promise<Response> {
  const type = params.grant_type;
  requireValid(type);
  requireValid(type === 'authorization_code' || type === 'refresh_token' || type === 'client_credentials', 'unsupported_grant_type');
  requireValid(client.grantTypes.includes(type), 'unauthorized_client');
  const cnf = await sender(ctx, client, request, certificate);
  const grant = type === 'authorization_code' ? await exchangeCode(ctx, client, params, cnf)
    : type === 'refresh_token' ? await refresh(ctx, client, params)
    : clientCredentials(client, params.scope);
  requireValid(grant.scope.every(s => client.scopes.includes(s)), 'invalid_scope');
  const { access, value } = await createAccess(ctx, client, grant, cnf);
  const refreshToken = type === 'authorization_code' && client.grantTypes.includes('refresh_token')
    ? await issue(ctx, 'refresh', grant, now() + refreshLifetime) : undefined;
  return respond({
    access_token: value, token_type: access.token_type, expires_in: lifetime, scope: access.scope,
    id_token: type === 'authorization_code' ? await idToken(ctx, grant) : undefined,
    refresh_token: refreshToken,
  });
}

/** RFC 7009 に従い、自分のアクセストークンまたは更新トークンだけを無効にする。 */
export async function revoke(ctx: Context, client: Fapi2Client, value?: string): Promise<Response> {
  requireValid(value);
  const record = await lookup<AccessRecord>(ctx, 'access', value);
  if (record?.access.client_id === client.clientId) await lookup(ctx, 'access', value, true);
  const grant = await lookup<Grant>(ctx, 'refresh', value);
  if (grant?.clientId === client.clientId) {
    await lookup(ctx, 'refresh', value, true);
    if (grant.family) await ctx.store.take(grant.family);
  }
  return new Response(null, { headers: { 'cache-control': 'no-store' } });
}

/** RFC 9701 の署名対象は認証した RS に向けたトークンだけに絞り、他は非アクティブとする。 */
export async function introspect(ctx: Context, client: Fapi2Client, request: Request, value?: string): Promise<Response> {
  requireValid(value);
  requireValid(client.introspectionAudience, 'unauthorized_client');
  const record = await lookup<AccessRecord>(ctx, 'access', value);
  const result = record?.access.aud === client.introspectionAudience
    ? { ...record.access, active: true, iss: ctx.issuer } : { active: false };
  const media = 'application/token-introspection+jwt';
  const accept = request.headers.get('accept');
  if (!accept?.split(',').some(item => item.split(';')[0]?.trim().toLowerCase() === media)) return respond(result);
  const jwt = await sign(ctx, {
    iss: ctx.issuer, aud: client.clientId, iat: now(), token_introspection: result,
  }, 'token-introspection+jwt');
  return new Response(jwt, { headers: { 'content-type': media, 'cache-control': 'no-store' } });
}
