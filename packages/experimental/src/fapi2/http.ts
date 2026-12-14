/** 呼出元に開示してよい OAuth エラーだけを保持する。 */
export class ProtocolError extends Error {
  constructor(readonly code: string, readonly status = 400, readonly challenge?: string) {
    super(code);
  }
}

/** 失敗時は未検証の値をエラー本文やリダイレクト先に反映しない。 */
export function requireValid(value: unknown, error = 'invalid_request'): asserts value {
  if (!value) throw new ProtocolError(error, error === 'invalid_client' ? 401 : 400);
}

/** パラメーターの重複を位置や値によらず拒否する。 */
export function unique(params: URLSearchParams): Record<string, string> {
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of params) {
    requireValid(!(key in fields));
    fields[key] = value;
  }
  return fields;
}

/** バックチャネルではフォーム本文だけを使い、複数の認証手段は受け付けない。 */
export async function form(request: Request): Promise<Record<string, string>> {
  requireValid(!new URL(request.url).search);
  requireValid(request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/x-www-form-urlencoded');
  const params = unique(new URLSearchParams(await request.text()));
  requireValid(!request.headers.has('authorization') && !('client_secret' in params), 'invalid_client');
  return params;
}

/** 認可コード、トークン、エラーをブラウザーやプロキシに保存させない。 */
export function respond(data: unknown, status = 200, challenge?: string): Response {
  const headers = new Headers({ 'cache-control': 'no-store', pragma: 'no-cache' });
  if (challenge) headers.set('www-authenticate', challenge);
  return Response.json(data, { status, headers });
}

/** ストアや鍵の例外はサーバーエラーとし、秘密情報を返さない。 */
export function failure(error: unknown): Response {
  if (error instanceof ProtocolError) return respond({ error: error.code }, error.status, error.challenge);
  return respond({ error: 'server_error' }, 500);
}
