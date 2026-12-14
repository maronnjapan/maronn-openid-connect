import { authenticate } from './authenticate.js';
import { authorize, push } from './authorization.js';
import { failure, form, requireValid, respond } from './http.js';
import { algorithms, checkSigningKey } from './jose.js';
import { protectedRecord, userinfo } from './resource.js';
import { introspect, revoke, token } from './token.js';
import type { Context, Fapi2Options, Fapi2Provider, VerifiedClientCertificate } from './types.js';

/** URI の正規化で意図しない別の発行者やリダイレクト先になる登録を拒否する。 */
function checkUrl(value: string, redirect = false): void {
  // WHATWG URL の補正で、登録した文字列と実際の転送先が食い違わないようにする。
  requireValid(/^https:\/\/[^/?#]/i.test(value) && !/[^\x21-\x7e]|[\\<>"`{}|^]|%(?![\da-f]{2})/i.test(value));
  const url = new URL(value);
  requireValid(url.protocol === 'https:' && !url.username && !url.password && !value.includes('#'));
  if (redirect) {
    requireValid(!['code', 'state', 'iss', 'response', 'error'].some(name => url.searchParams.has(name)));
  } else {
    requireValid(!value.endsWith('/') && !value.includes('?') && value === url.origin + url.pathname.replace(/\/$/, ''));
  }
}

/** 誤設定された認証方式や送信者制約がフォールバックに化けないよう起動時に拒否する。 */
function checkOptions(options: Fapi2Options): void {
  checkUrl(options.issuer);
  if (options.mtlsBaseUrl !== undefined) checkUrl(options.mtlsBaseUrl);
  const ids = new Set<string>();
  requireValid(options.clients.length && options.store && typeof options.authorize === 'function');
  for (const client of options.clients) {
    requireValid(client.clientId && !ids.has(client.clientId));
    ids.add(client.clientId);
    const auth = client.authentication;
    requireValid(auth.method === 'tls_client_auth' ? auth.subjectDn?.trim() : auth.method === 'private_key_jwt' && auth.keys.length);
    requireValid(client.senderConstraint === 'mtls' || client.senderConstraint === 'dpop');
    requireValid(client.grantTypes.every(type => ['authorization_code', 'refresh_token', 'client_credentials'].includes(type)));
    requireValid(client.scopes.every(scope => /^[\x21\x23-\x5b\x5d-\x7e]+$/.test(scope)));
    requireValid(client.requestObjectKeys === undefined || client.requestObjectKeys.length > 0);
    if (client.grantTypes.includes('authorization_code')) {
      requireValid(client.redirectUris?.length);
      for (const uri of client.redirectUris) checkUrl(uri, true);
    } else {
      requireValid(!client.grantTypes.includes('refresh_token'));
    }
  }
}

/** 通常のバックチャネルと RFC 8705 §5 の mTLS エイリアスのパスを共通化する。 */
function endpoints(base: string) {
  return {
    token_endpoint: base + '/token',
    pushed_authorization_request_endpoint: base + '/par',
    userinfo_endpoint: base + '/userinfo',
    introspection_endpoint: base + '/introspect',
    revocation_endpoint: base + '/revoke',
  };
}

/** OIDC Discovery と RFC 8414 で実際に有効な署名方式とクライアントの登録内容を公開する。 */
function discovery(ctx: Context): Response {
  const clients = ctx.clients;
  const interactive = clients.filter(c => c.grantTypes.includes('authorization_code'));
  const jar = interactive.some(c => c.requestObjectKeys);
  const jarm = interactive.some(c => c.requireJarm);
  const methods = [...new Set(clients.map(c => c.authentication.method))];
  const assertionAlgorithms = methods.includes('private_key_jwt') ? algorithms : undefined;
  const modes = interactive.some(c => !c.requireJarm) ? ['query'] : [];
  if (jarm) modes.push('jwt', 'query.jwt');
  return respond({
    issuer: ctx.issuer, authorization_endpoint: ctx.issuer + '/authorize', jwks_uri: ctx.issuer + '/jwks',
    ...endpoints(ctx.issuer),
    mtls_endpoint_aliases: ctx.mtlsBaseUrl ? endpoints(ctx.mtlsBaseUrl) : undefined,
    response_types_supported: ['code'], response_modes_supported: modes.length ? modes : ['query'],
    grant_types_supported: [...new Set(clients.flatMap(c => c.grantTypes))],
    scopes_supported: [...new Set(clients.flatMap(c => c.scopes))],
    claims_supported: ['iss', 'aud', 'iat', 'exp', 'sub', 'auth_time', 'nonce', ...(ctx.supportedClaims ?? [])],
    subject_types_supported: ['public'], claims_parameter_supported: true,
    token_endpoint_auth_methods_supported: methods,
    token_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    introspection_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    revocation_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    introspection_endpoint_auth_methods_supported: methods, revocation_endpoint_auth_methods_supported: methods,
    introspection_signing_alg_values_supported: [ctx.alg],
    id_token_signing_alg_values_supported: [ctx.alg],
    authorization_signing_alg_values_supported: jarm ? [ctx.alg] : undefined,
    request_object_signing_alg_values_supported: jar ? algorithms : undefined,
    request_parameter_supported: jar, request_uri_parameter_supported: false,
    require_signed_request_object: jar && interactive.every(c => c.requestObjectKeys),
    require_pushed_authorization_requests: true, authorization_response_iss_parameter_supported: true,
    code_challenge_methods_supported: ['S256'],
    tls_client_certificate_bound_access_tokens: clients.some(c => c.senderConstraint === 'mtls'),
    dpop_signing_alg_values_supported: clients.some(c => c.senderConstraint === 'dpop') ? algorithms : undefined,
  });
}

/** 公開 URL で経路を特定し、フロントチャネルと mTLS エイリアスの公開範囲を分ける。 */
async function dispatch(ctx: Context, request: Request, certificate?: VerifiedClientCertificate): Promise<Response> {
  const url = new URL(request.url);
  const route = url.origin + url.pathname;
  const issuer = new URL(ctx.issuer);
  const oauth = issuer.origin + '/.well-known/oauth-authorization-server' + (issuer.pathname === '/' ? '' : issuer.pathname);
  if (route === ctx.issuer + '/.well-known/openid-configuration' || route === oauth) {
    requireValid(request.method === 'GET');
    return discovery(ctx);
  }
  if (route === ctx.issuer + '/jwks') {
    requireValid(request.method === 'GET');
    return respond({ keys: [ctx.jwk] });
  }
  if (route === ctx.issuer + '/authorize') {
    requireValid(request.method === 'GET');
    return authorize(ctx, request);
  }
  const base = ctx.mtlsBaseUrl && route.startsWith(ctx.mtlsBaseUrl + '/') ? ctx.mtlsBaseUrl : ctx.issuer;
  const paths = endpoints(base);
  if (route === paths.userinfo_endpoint) {
    requireValid(request.method === 'GET' || request.method === 'POST');
    return userinfo(ctx, request, certificate);
  }
  if (!Object.values(paths).includes(route)) return new Response(null, { status: 404 });
  requireValid(request.method === 'POST');
  const params = await form(request);
  const client = await authenticate(ctx, params, certificate);
  if (route === paths.pushed_authorization_request_endpoint) return push(ctx, client, request, params);
  if (route === paths.token_endpoint) return token(ctx, client, request, params, certificate);
  if (route === paths.revocation_endpoint) return revoke(ctx, client, params.token);
  return introspect(ctx, client, request, params.token);
}

/**
 * FAPI 2.0 専用 issuer の Fetch ハンドラーを作る。
 * 通常 OP の PAR 省略や Bearer へのフォールバックを同じ issuer に持ち込まない。
 * @spec FAPI 2.0 Security Profile Final §5.3.2
 * @spec FAPI 2.0 Message Signing Final §5.3 / §5.4 / §5.5
 */
export async function createFapi2Provider(options: Fapi2Options): Promise<Fapi2Provider> {
  const ctx = {
    ...options, clients: structuredClone(options.clients), signingKey: { ...options.signingKey },
    ...await checkSigningKey(options.signingKey),
  };
  checkOptions(ctx);
  return {
    async handleRequest(request, certificate) {
      try {
        return await dispatch(ctx, request, certificate);
      } catch (error) {
        return failure(error);
      }
    },
    async verifyAccessToken(request, resource, requiredScopes, certificate) {
      try {
        requireValid(resource);
        return (await protectedRecord(ctx, request, resource, requiredScopes, certificate)).access;
      } catch (error) {
        return failure(error);
      }
    },
  };
}
