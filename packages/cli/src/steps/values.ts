/**
 * The values of the provider a function of steps.config.ts can take, by
 * endpoint id. This is the one place to add, rename or remove one.
 *
 * Which steps a value is available after is not written here: it is read from
 * the pipeline.ts, or the page of a screen without one, of the generation (steps.ts), so it follows the enabled
 * features and the order of a flow document. The type check of the generated
 * code (scripts/test-matrix.mjs) fails when `type` no longer fits what `read`
 * gives. Nothing checks `meaning`: review it when the code it describes changes.
 *
 * Leave out the signing keys, the stores, the secret of a client and the
 * tokens: a function outside the provider must not get them.
 */
export interface StepValue {
  /** The name the function takes it by. It stays when the name in the code changes. */
  name: string;
  /** Its TypeScript type, of basic shapes only (no type of the provider). */
  type: string;
  /** What it is, for the person who writes the function. Printed as the JSDoc of step-values.ts. */
  meaning: string;
  /** The expression that gives it in the code: a variable a step gives, or what is read from one. It starts with the variable. */
  read: string;
}

/** What a screen of the authorization flow knows of the request, from the transaction it loads. */
const TRANSACTION_VALUES: readonly StepValue[] = [
  { name: 'clientId', type: 'string', read: 'transaction.clientId', meaning: '認可を求めるクライアントの ID。' },
  { name: 'redirectUri', type: 'string', read: 'transaction.redirectUri', meaning: '応答を返すリダイレクト URI。' },
  { name: 'scopes', type: 'readonly string[]', read: "transaction.scope.split(' ').filter(Boolean)", meaning: 'クライアントが求めたスコープ。認める条件を満たさない `offline_access` は、`/authorize` で除いてある。' },
  { name: 'loginHint', type: 'string | undefined', read: 'transaction.loginHint', meaning: 'リクエストの `login_hint`。なければ undefined。' },
  { name: 'acrValues', type: 'string | undefined', read: 'transaction.acrValues', meaning: 'リクエストの `acr_values`（空白区切り）。なければ undefined。' },
];

export const STEP_VALUES: Readonly<Record<string, readonly StepValue[]>> = {
  authorize: [
    { name: 'clientId', type: 'string', read: 'client.clientId', meaning: '認可を求めるクライアントの ID。' },
    { name: 'redirectUri', type: 'string', read: 'redirectUri', meaning: '応答を返すリダイレクト URI。' },
    { name: 'scopes', type: 'readonly string[]', read: 'validatedRequest.scope', meaning: 'クライアントが求めたスコープ。' },
    { name: 'loginHint', type: 'string | undefined', read: 'validatedRequest.loginHint', meaning: 'リクエストの `login_hint`。なければ undefined。' },
    { name: 'acrValues', type: 'string | undefined', read: 'validatedRequest.acrValues', meaning: 'リクエストの `acr_values`（空白区切り）。なければ undefined。' },
    { name: 'hintedSubject', type: 'string | undefined', read: 'verifiedHintSubject', meaning: '検証した `id_token_hint` が示すユーザー。なければ undefined。' },
  ],
  token: [
    { name: 'grantType', type: 'string', read: 'params.grant_type', meaning: 'リクエストの `grant_type`。まだ検証していない。' },
    { name: 'clientId', type: 'string', read: 'tokenClient.clientId', meaning: '認証したクライアントの ID。' },
    { name: 'clientScopes', type: 'readonly string[] | undefined', read: 'tokenClient.scope', meaning: 'そのクライアントが要求してよいスコープ。制限がなければ undefined。' },
    { name: 'scopes', type: 'readonly string[]', read: 'validatedRequest.scope', meaning: 'トークンに付くスコープ。' },
    { name: 'subject', type: 'string', read: 'subject', meaning: 'トークンの対象のユーザー。' },
    { name: 'authTime', type: 'number | undefined', read: 'authTime', meaning: 'ユーザーが認証した時刻（Unix 時刻の秒）。記録がなければ undefined。' },
    { name: 'issuesRefreshToken', type: 'boolean', read: 'refreshTokenDecision.issueRefreshToken', meaning: 'リフレッシュトークンを発行するなら true。' },
    { name: 'acr', type: 'string | undefined', read: 'acr', meaning: 'トークンに入れる `acr`。`acrResolver` を渡していない OP では、クライアントが求めた値がそのまま入るので、認証の強さを確かめるのには使えない。なければ undefined。' },
    { name: 'amr', type: 'readonly string[] | undefined', read: 'amr', meaning: 'ユーザーの認証の方法（`amr`）。記録がなければ undefined。' },
  ],
  login: [
    ...TRANSACTION_VALUES,
    { name: 'remainingAttempts', type: 'number', read: 'failure.remainingAttempts', meaning: '残りの試行回数。0 ならロックアウトした。' },
    { name: 'loginMethod', type: 'string', read: 'user.method', meaning: '認証に使ったログイン方式の `id`。パスワードなら `password`。' },
    { name: 'subject', type: 'string', read: 'user.subject', meaning: '認証したユーザー。' },
    { name: 'authTime', type: 'number', read: 'authTime', meaning: 'ユーザーが認証した時刻（Unix 時刻の秒）。' },
  ],
  'login-google': [
    { name: 'subject', type: 'string', read: 'user.subject', meaning: 'Google のアカウントに対応する OP のユーザー。' },
    ...TRANSACTION_VALUES,
    { name: 'authTime', type: 'number', read: 'authTime', meaning: 'ユーザーが認証した時刻（Unix 時刻の秒）。' },
  ],
  consent: [
    ...TRANSACTION_VALUES,
    { name: 'subject', type: 'string', read: 'session.subject', meaning: 'ログインしているユーザー。' },
    { name: 'authTime', type: 'number', read: 'session.authTime', meaning: 'ユーザーが認証した時刻（Unix 時刻の秒）。' },
    { name: 'grantedScopes', type: 'readonly string[]', read: 'grantedScope', meaning: 'ユーザーが許可したスコープ。' },
  ],
  logout: [
    {
      name: 'outcome',
      type: "'confirmation' | 'redirect' | 'completed' | 'invalid_confirmation'",
      read: 'outcome.kind',
      meaning: '処理の結果。`confirmation` は確認の画面を出す。`redirect` と `completed` はログアウトの処理を終えた（終えるセッションが無かったときも同じ）。`invalid_confirmation` は確認の値が正しくない。',
    },
  ],
  device: [
    {
      name: 'outcome',
      type: "'code_entry' | 'login' | 'approval' | 'completed' | 'invalid_user_code' | 'invalid_credentials' | 'locked_out' | 'session_required' | 'error'",
      read: 'outcome.kind',
      meaning: '処理の結果。`code_entry` はコードを入力する画面、`login` はログインの画面、`approval` は承認の画面を出す。`completed` は承認か拒否を記録した。`locked_out` はログインに失敗し続けたので、拒否を記録した。ほかは失敗。',
    },
    { name: 'approved', type: 'boolean | undefined', read: "outcome.kind === 'completed' ? outcome.approved : undefined", meaning: '`outcome` が `completed` のとき、承認なら true、拒否なら false。ほかは undefined。' },
  ],
  ciba: [
    {
      name: 'outcome',
      type: "'login' | 'pending_requests' | 'completed' | 'invalid_credentials' | 'invalid_decision' | 'locked_out' | 'session_required' | 'error'",
      read: 'outcome.kind',
      meaning: '処理の結果。`login` はログインの画面、`pending_requests` は承認を待つリクエストの一覧を出す。`completed` は承認か拒否を記録した。ほかは失敗。',
    },
    { name: 'approved', type: 'boolean | undefined', read: "outcome.kind === 'completed' ? outcome.approved : undefined", meaning: '`outcome` が `completed` のとき、承認なら true、拒否なら false。ほかは undefined。' },
  ],
  'check-session': [
    { name: 'isClientOrigin', type: 'boolean', read: 'expected', meaning: 'メッセージの送り主が、クライアントのリダイレクト URI のオリジンなら true。' },
  ],
  userinfo: [
    { name: 'clientId', type: 'string', read: 'tokenInfo.clientId', meaning: 'アクセストークンを受け取ったクライアントの ID。' },
    { name: 'subject', type: 'string', read: 'tokenInfo.sub', meaning: 'アクセストークンの対象のユーザー。' },
    { name: 'scopes', type: 'readonly string[]', read: 'tokenInfo.scope', meaning: 'アクセストークンのスコープ。' },
  ],
};
