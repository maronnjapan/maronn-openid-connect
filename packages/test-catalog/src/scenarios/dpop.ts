import type { RequestScenario } from '../premises.js';

/**
 * A DPoP case (RFC 9449): a request at an endpoint that sends a DPoP proof,
 * presents a DPoP-bound token or code, or names the key to bind, with the
 * features it needs besides dpop.
 */
function dpop(endpoint: string, id: string, requires: readonly string[], title: string, purpose: string, expected: RequestScenario['expected']): RequestScenario {
  return { endpoint, id, feature: 'dpop', ...(requires.length === 0 ? {} : { requires }), title, purpose, expected };
}

export const dpopScenarios: readonly RequestScenario[] = [
  dpop('token', 'token-dpop-authorization-code', ['pkce'], 'DPoP proof を添えて認可コードを交換する',
    '公開クライアントが自分で作った鍵で DPoP proof に署名し、DPoP ヘッダーに付けて認可コードを交換する。',
    { status: 200, description: 'token_type が DPoP のトークンを発行し、アクセストークンとリフレッシュトークンを proof の鍵に束縛' }),
  dpop('token', 'token-dpop-refresh', ['refresh-token'], 'DPoP に束縛したリフレッシュトークンで更新する',
    'DPoP proof を添えて受け取った公開クライアントのリフレッシュトークンを、同じ鍵の DPoP proof とともに送る。',
    { status: 200, description: '同じ鍵に束縛した新しいトークンを発行' }),
  dpop('token', 'token-dpop-refresh-other-key', ['refresh-token'], '別の鍵の DPoP proof でリフレッシュする',
    'リフレッシュトークンを束縛した鍵と異なる鍵の DPoP proof では、トークンを更新できないことを確かめる。',
    { status: 400, error: 'invalid_grant', description: '束縛した鍵と DPoP proof の鍵の不一致を拒否' }),
  dpop('token', 'token-dpop-code-bound', ['pkce'], 'dpop_jkt で束縛した認可コードを交換する',
    '認可リクエストの dpop_jkt で鍵を指定して受け取ったコードを、その鍵の DPoP proof を添えて交換する。',
    { status: 200, description: '認可コードを束縛した鍵にトークンを束縛して発行' }),
  dpop('token', 'token-dpop-code-other-key', ['pkce'], 'dpop_jkt と別の鍵で認可コードを交換する',
    '認可リクエストの dpop_jkt と異なる鍵の DPoP proof では、認可コードを交換できないことを確かめる。',
    { status: 400, error: 'invalid_grant', description: '認可コードを束縛した鍵との不一致を拒否' }),
  dpop('token', 'token-dpop-required-by-client', ['pkce'], 'DPoP を必須にしたクライアントが proof なしで交換する',
    'dpop_bound_access_tokens を登録したクライアントが、DPoP ヘッダーを付けずに認可コードを交換する。',
    { status: 400, error: 'invalid_dpop_proof', description: 'DPoP proof のないトークンリクエストを拒否' }),
  dpop('token', 'token-dpop-proof-other-endpoint', ['client-credentials'], '別のエンドポイント宛ての DPoP proof を送る',
    'htu が PAR エンドポイントの DPoP proof を、トークンエンドポイントへの client_credentials のリクエストに付ける。',
    { status: 400, error: 'invalid_dpop_proof', description: 'htu がリクエストの URI と一致しない DPoP proof を拒否' }),
  dpop('token', 'token-dpop-proof-replayed', ['client-credentials'], '使用済みの DPoP proof を再送する',
    '受け付けられた client_credentials のリクエストを、同じ DPoP proof のまま送り直す。',
    { status: 400, error: 'invalid_dpop_proof', description: '一度受け付けた jti の DPoP proof を拒否' }),
  dpop('token', 'token-dpop-proof-expired', ['client-credentials'], '時間が経った DPoP proof を送る',
    'iat が 10 分前の DPoP proof を付けて、DPoP proof を受け付ける時間の範囲を確かめる。',
    { status: 400, error: 'invalid_dpop_proof', description: 'iat が受け付ける範囲の外の DPoP proof を拒否' }),

  dpop('userinfo', 'userinfo-dpop', [], 'DPoP に束縛したトークンでプロフィールを取得する',
    'Authorization: DPoP でアクセストークンを提示し、そのハッシュ（ath）を含む DPoP proof を添える。',
    { status: 200, description: 'sub と許可されたクレームを JSON で返す' }),
  dpop('userinfo', 'userinfo-dpop-as-bearer', [], 'DPoP に束縛したトークンを Bearer で提示する',
    'DPoP の鍵に束縛したアクセストークンを、DPoP proof のない Bearer トークンとして使えないことを確かめる。',
    { status: 401, error: 'invalid_token', description: 'Bearer で提示された、DPoP に束縛したトークンを拒否' }),
  dpop('userinfo', 'userinfo-dpop-without-proof', [], 'DPoP スキームで proof を付けずに提示する',
    'Authorization: DPoP でアクセストークンを提示し、DPoP ヘッダーを付け忘れたときの応答を確かめる。',
    { status: 401, error: 'invalid_dpop_proof', description: 'DPoP proof がないことを DPoP のチャレンジで返す' }),
  dpop('userinfo', 'userinfo-dpop-other-key', [], '別の鍵の DPoP proof でトークンを提示する',
    'トークンを束縛した鍵ではない鍵の DPoP proof では、利用者情報を取得できないことを確かめる。',
    { status: 401, error: 'invalid_token', description: 'トークンを束縛した鍵と異なる DPoP proof を拒否' }),

  dpop('par', 'par-dpop-bound', ['par'], 'PAR で認可コードを DPoP の鍵に束縛する',
    '認可パラメータを DPoP proof を添えてプッシュし、発行される認可コードを束縛する鍵を示す。',
    { status: 201, description: 'proof の鍵を dpop_jkt として認可リクエストを保存し、request_uri と expires_in を返す' }),
  dpop('par', 'par-dpop-jkt-mismatch', ['par'], 'dpop_jkt と DPoP proof の鍵の不一致を確認する',
    'プッシュするパラメータの dpop_jkt と異なる鍵で署名した DPoP proof を添える。',
    { status: 400, error: 'invalid_dpop_proof', description: '二つの鍵の不一致を拒否' }),

  dpop('authorize', 'authorize-dpop-jkt', [], '認可コードを束縛する鍵を指定して認可を始める',
    'クライアントの DPoP の鍵の JWK Thumbprint を dpop_jkt に入れ、認可コードをその鍵に束縛する。',
    { status: 302, description: '認可トランザクションを保存してログイン画面に進む', redirectPath: '/login' }),
  dpop('authorize', 'authorize-dpop-jkt-invalid', [], 'JWK Thumbprint ではない dpop_jkt を確認する',
    'dpop_jkt に JWK Thumbprint の形でない値を指定したとき、登録済みコールバックで受け取るエラーを確認する。',
    { status: 302, error: 'invalid_request', description: '登録済みコールバックへ dpop_jkt のエラーを返す' }),

  dpop('register', 'register-dpop-bound-client', ['dynamic-client-registration'], '常に DPoP を使うクライアントを登録する',
    'dpop_bound_access_tokens=true を登録し、DPoP proof のないトークンリクエストを受け付けないようにする。',
    { status: 201, description: 'dpop_bound_access_tokens を含む登録済みメタデータを返す' }),
  dpop('register', 'register-dpop-invalid-metadata', ['dynamic-client-registration'], '真偽値でない dpop_bound_access_tokens を確認する',
    'dpop_bound_access_tokens に文字列を指定したメタデータを登録したときの応答を確認する。',
    { status: 400, error: 'invalid_client_metadata', description: 'クライアントのメタデータの検証エラーを返す' }),
];
