/**
 * The values of the provider a function of steps.config.ts can take, by
 * endpoint id. This is the one place to add, rename or remove one.
 *
 * Which steps a value is available after is not written here: it is read from
 * the pipeline.ts of the generation (steps.ts), so it follows the enabled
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
  /** The expression that gives it in pipeline.ts: a variable a step gives, or a field of one. */
  read: string;
}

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
  userinfo: [
    { name: 'clientId', type: 'string', read: 'tokenInfo.clientId', meaning: 'アクセストークンを受け取ったクライアントの ID。' },
    { name: 'subject', type: 'string', read: 'tokenInfo.sub', meaning: 'アクセストークンの対象のユーザー。' },
    { name: 'scopes', type: 'readonly string[]', read: 'tokenInfo.scope', meaning: 'アクセストークンのスコープ。' },
  ],
};
