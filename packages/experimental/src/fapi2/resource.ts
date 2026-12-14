import type { AccessRecord, Context, VerifiedClientCertificate } from './types.js';
import { certificateBinding, verifyProof } from './authenticate.js';
import { ProtocolError, requireValid, respond } from './http.js';
import { lookup } from './store.js';

/** UserInfo と同居する RS の両方で、ヘッダー、失効、送信者、対象、scope を確認する。 */
export async function protectedRecord(
  ctx: Context, request: Request, resource: string | undefined, requiredScopes: readonly string[],
  certificate?: VerifiedClientCertificate,
): Promise<AccessRecord> {
  const url = new URL(request.url);
  requireValid(url.protocol === 'https:' && !url.searchParams.has('access_token'));
  const match = /^(Bearer|DPoP) +([a-zA-Z0-9_-]+)$/i.exec(request.headers.get('authorization') ?? '');
  const scheme = match?.[1]?.toLowerCase() === 'dpop' ? 'DPoP' : 'Bearer';
  const value = match?.[2];
  if (!value) throw new ProtocolError('invalid_token', 401, scheme);
  const record = await lookup<AccessRecord>(ctx, 'access', value);
  try {
    requireValid(record && record.access.token_type === scheme);
    const { cnf, aud } = record.access;
    if (resource !== undefined) requireValid(resource && resource === aud);
    if ('jkt' in cnf) {
      requireValid(cnf.jkt === await verifyProof(ctx, request, value));
    } else {
      requireValid(!request.headers.has('dpop'));
      requireValid(cnf['x5t#S256'] === (await certificateBinding(certificate))['x5t#S256']);
    }
  } catch (error) {
    if (!(error instanceof ProtocolError)) throw error;
    throw new ProtocolError('invalid_token', 401, scheme + ' error="invalid_token"');
  }
  if (!requiredScopes.every(s => record.access.scope.split(' ').includes(s))) {
    throw new ProtocolError('insufficient_scope', 403, scheme + ' error="insufficient_scope"');
  }
  return record;
}

/** OIDC Core §5.3 の応答には当該 grant の利用者情報だけを入れる。 */
export async function userinfo(ctx: Context, request: Request, certificate?: VerifiedClientCertificate): Promise<Response> {
  if (request.method === 'POST') {
    requireValid(!new URLSearchParams(await request.text()).has('access_token'));
  }
  const record = await protectedRecord(ctx, request, undefined, ['openid'], certificate);
  requireValid(record.userInfo, 'invalid_token');
  return respond(record.userInfo);
}
