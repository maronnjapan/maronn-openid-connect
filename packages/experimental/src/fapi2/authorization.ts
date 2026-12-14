import {
  parseClaimsRequestParameter, validateAuthorizationCodePkce, validateMaxAge, validatePrompt,
} from '@maronn-openid-connect/core';
import type { Code, Context, Fapi2Authorization, Fapi2Client, Fapi2Decision } from './types.js';
import { verifyProof } from './authenticate.js';
import { ProtocolError, requireValid, respond, unique } from './http.js';
import { sign, unpack, verifySignature } from './jose.js';
import { codeLifetime, issue, lookup, now, registerFamily } from './store.js';

const parLifetime = 90;
const authenticationFields = ['client_id', 'client_assertion_type', 'client_assertion'];

/** OAuth の scope-token 文法と登録範囲を検証し、順序に依存せずスコープを取り出す。 */
export function scopes(value: string | undefined, allowed: readonly string[]): string[] {
  const requested = value?.split(' ');
  requireValid(requested?.length && requested.every(s => /^[\x21\x23-\x5b\x5d-\x7e]+$/.test(s) && allowed.includes(s)), 'invalid_scope');
  return [...new Set(requested)];
}

/** FAPI 2.0 MS §5.3.1 の署名と時刻制約を確認し、署名対象だけを認可パラメーターにする。 */
async function signedRequest(ctx: Context, client: Fapi2Client, form: Record<string, string>): Promise<Record<string, string>> {
  try {
    requireValid(client.requestObjectKeys && form.request);
    requireValid(Object.keys(form).every(k => k === 'request' || authenticationFields.includes(k)));
    const jwt = unpack(form.request);
    const { header, claims } = jwt;
    const typ = typeof header.typ === 'string' ? header.typ.toLowerCase() : header.typ;
    requireValid(!('jwk' in header) && (typ === undefined || typ === 'jwt' || typ === 'oauth-authz-req+jwt'));
    await verifySignature(jwt, client.requestObjectKeys);
    const { iss, aud, exp, nbf, iat } = claims;
    const time = now();
    requireValid(iss === client.clientId && claims.client_id === client.clientId);
    requireValid(aud === ctx.issuer || (Array.isArray(aud) && aud.every(v => typeof v === 'string') && aud.includes(ctx.issuer)));
    requireValid(typeof nbf === 'number' && nbf >= time - 3600 && nbf <= time + 10);
    requireValid(typeof exp === 'number' && exp > time && exp > nbf && exp <= nbf + 3600);
    requireValid(iat === undefined || (typeof iat === 'number' && Number.isFinite(iat) && iat <= time + 10));
    const fields: Record<string, string> = Object.create(null);
    for (const [name, value] of Object.entries(claims)) {
      if (['iss', 'aud', 'exp', 'nbf', 'iat', 'jti'].includes(name)) continue;
      requireValid(!['request', 'request_uri', 'client_assertion', 'client_assertion_type', 'client_secret'].includes(name));
      if (name === 'claims' && typeof value === 'object') fields[name] = JSON.stringify(value);
      else if (name === 'max_age' && typeof value === 'number') fields[name] = String(value);
      else {
        requireValid(typeof value === 'string');
        fields[name] = value;
      }
    }
    return fields;
  } catch {
    throw new ProtocolError('invalid_request_object');
  }
}

/** RFC 9449 §10.1 の dpop_jkt と PAR で提示した proof のどちらからもコードを鍵に束縛する。 */
async function parKey(ctx: Context, request: Request, client: Fapi2Client, jkt?: string): Promise<string | undefined> {
  const proof = request.headers.has('dpop');
  if (proof || jkt !== undefined) requireValid(client.senderConstraint === 'dpop');
  if (jkt !== undefined) requireValid(/^[A-Za-z0-9_-]{43}$/.test(jkt));
  if (!proof) return jkt;
  const actual = await verifyProof(ctx, request);
  requireValid(jkt === undefined || jkt === actual);
  return actual;
}

/** 認証済み PAR に限って、検証を終えた認可要求を短時間だけ保存する。 */
export async function push(ctx: Context, client: Fapi2Client, request: Request, body: Record<string, string>): Promise<Response> {
  requireValid(client.grantTypes.includes('authorization_code'), 'unauthorized_client');
  requireValid(!('request_uri' in body));
  if (client.requestObjectKeys) requireValid(body.request);
  const params = client.requestObjectKeys ? await signedRequest(ctx, client, body) : body;
  requireValid(!('request' in params) && params.client_id === client.clientId);
  requireValid(params.response_type === 'code', 'unsupported_response_type');
  const mode = params.response_mode;
  requireValid(client.requireJarm ? mode === 'jwt' || mode === 'query.jwt' : mode === undefined || mode === 'query');
  const redirectUri = params.redirect_uri;
  requireValid(redirectUri && client.redirectUris?.includes(redirectUri));
  const scope = scopes(params.scope, client.scopes);
  const jkt = await parKey(ctx, request, client, params.dpop_jkt);
  let record: Fapi2Authorization;
  try {
    const { codeChallenge } = validateAuthorizationCodePkce(params, { clientType: 'confidential' }, redirectUri);
    requireValid(codeChallenge);
    record = {
      clientId: client.clientId, scope, redirectUri, challenge: codeChallenge, jkt,
      state: params.state, nonce: params.nonce, acrValues: params.acr_values,
      claims: parseClaimsRequestParameter(params, redirectUri),
      prompt: params.prompt === undefined ? undefined : validatePrompt(params.prompt, redirectUri),
      maxAge: params.max_age === undefined ? undefined : validateMaxAge(params.max_age, redirectUri),
    };
  } catch {
    throw new ProtocolError('invalid_request');
  }
  const request_uri = await issue(ctx, 'par', record, now() + parLifetime);
  return respond({ request_uri, expires_in: parLifetime }, 201);
}

/** 信頼済みの redirect_uri だけに、成功と拒否を同じモードで返す。 */
async function redirect(ctx: Context, client: Fapi2Client, record: Pick<Fapi2Authorization, 'redirectUri' | 'state'>, result: { code: string } | { error: string }): Promise<Response> {
  // RFC 6749 §3.1.2。登録済みのクエリを URLSearchParams で再符号化しない。
  const responseParams = new URLSearchParams();
  const params = { ...result, state: record.state, iss: ctx.issuer };
  if (client.requireJarm) {
    const response = await sign(ctx, { ...params, aud: client.clientId, exp: now() + 60 });
    responseParams.set('response', response);
  } else {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) responseParams.set(key, value);
    }
  }
  const uri = record.redirectUri;
  const query = uri.indexOf('?');
  const separator = query < 0 ? '?' : query === uri.length - 1 ? '' : '&';
  const location = uri + separator + responseParams.toString();
  return new Response(null, {
    status: 303, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  });
}

/** 認証・同意結果の時刻と要求された認証条件を確認し、コードの有効期間を 60 秒に制限する。 */
async function complete(ctx: Context, client: Fapi2Client, record: Fapi2Authorization, decision: Fapi2Decision): Promise<Response> {
  if ('error' in decision) return redirect(ctx, client, record, { error: decision.error });
  const { authTime, user } = decision;
  requireValid(typeof user.sub === 'string' && user.sub && Number.isSafeInteger(authTime) && authTime > 0 && authTime <= now());
  if (record.maxAge !== undefined && record.maxAge > 0 && authTime + record.maxAge < now()) {
    return redirect(ctx, client, record, { error: 'login_required' });
  }
  const code: Code = {
    clientId: record.clientId, identity: decision, scope: record.scope, claims: record.claims, nonce: record.nonce,
    challenge: record.challenge, redirectUri: record.redirectUri, jkt: record.jkt,
  };
  const value = await issue(ctx, 'code', code, now() + codeLifetime);
  await registerFamily(ctx, client.clientId, value);
  return redirect(ctx, client, record, { code: value });
}

/** 画面の再表示中は PAR を維持し、最終応答を返す直前に一度だけ消費する。 */
export async function authorize(ctx: Context, request: Request): Promise<Response> {
  const params = unique(new URL(request.url).searchParams);
  const uri = params.request_uri;
  requireValid(params.client_id && !('request' in params));
  const client = ctx.clients.find(c => c.clientId === params.client_id);
  requireValid(client && client.grantTypes.includes('authorization_code') && client.redirectUris);
  if (!uri) {
    requireValid(params.redirect_uri && client.redirectUris.includes(params.redirect_uri));
    return redirect(ctx, client, { redirectUri: params.redirect_uri, state: params.state }, { error: 'invalid_request' });
  }
  const record = await lookup<Fapi2Authorization>(ctx, 'par', uri);
  if (!record || record.clientId !== client.clientId) {
    // PAR が不明なら、登録先が一つに定まる場合に限りエラーだけを送る。
    const target = params.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : undefined);
    requireValid(target && client.redirectUris.includes(target), 'invalid_request_uri');
    return redirect(ctx, client, { redirectUri: target }, { error: 'invalid_request_uri' });
  }
  requireValid(client.redirectUris.includes(record.redirectUri));
  // RFC 9126 §4 のフロントチャネルでは PAR の値を上書きしない。
  const decision = await ctx.authorize(request, structuredClone(record));
  if (decision instanceof Response) {
    requireValid(!record.prompt?.includes('none') && decision.status !== 307 && decision.status !== 308);
    return decision;
  }
  const consumed = await lookup<Fapi2Authorization>(ctx, 'par', uri, true);
  requireValid(consumed, 'invalid_request_uri');
  return complete(ctx, client, consumed, decision);
}
