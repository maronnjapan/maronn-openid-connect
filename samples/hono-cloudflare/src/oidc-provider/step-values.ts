import type { EndpointResponse } from './endpoints/response.js';
import type { ProviderRequest } from './http.js';

/**
 * 差し込んだ関数が返した値。同じリクエストで後に動く関数が、`results` として受け取る。
 *
 * 関数が返したオブジェクトの項目が、名前ごとに入る。同じ名前は、後から返した値になる。
 * 項目の型は unknown である。型を付けるには、steps.config.ts に次のように書く。
 *
 *   declare module './step-values.js' {
 *     interface StepResults { tenant?: string }
 *   }
 */
export interface StepResults {
  /** 応答の印なので、値の名前には使えない。 */
  status?: never;
  [name: string]: unknown;
}

/** 使える値がない位置で受け取る値。 */
export type NoValues = Readonly<Record<never, never>>;
/** 差し込む関数が受け取る引数。 */
export type StepInput<Values> = Values & { readonly results: Readonly<StepResults> };
type Returned<Value> = Value | null | undefined | void | Promise<Value | null | undefined | void>;
/** StepResults の項目のうち、名前が決まっているもの。 */
type Named = { [Name in keyof StepResults as string extends Name ? never : Name]: StepResults[Name] };
/** 後の関数に渡す値。interface で型を付けたオブジェクトも返せる。Promise、関数、配列は値にならない。 */
type Passed = StepResults | (object & Named & { then?: never; call?: never; length?: never });

/** 差し込む関数。返した値は、同じリクエストで後に動く関数が `results` として受け取る。応答は返せない。 */
export type StepFunction<Values> = (input: StepInput<Values>) => Returned<Passed>;

/**
 * 応答を返せる関数。
 *
 * `canRespond` が true のとき、`run` が `status` を持つオブジェクトを返すと、それを応答として返し、リクエストの処理はそこで終わる。
 * `status` を持たないオブジェクトは、後の関数に渡す値になる。何も返さなければ次へ進む。
 */
export interface RespondingStep<Values> {
  run: (input: StepInput<Values>) => Returned<EndpointResponse | Passed>;
  canRespond: true;
}

type Insert<Values> = readonly (StepFunction<Values> | RespondingStep<Values>)[];

/** `/authorize` の `resolve-client` の後で使える値。 */
export interface AuthorizeAfterResolveClient {
  /** 認可を求めるクライアントの ID。 */
  clientId: string;
}

/** `/authorize` の `resolve-redirect-uri` の後で使える値。 */
export interface AuthorizeAfterResolveRedirectUri extends AuthorizeAfterResolveClient {
  /** 応答を返すリダイレクト URI。 */
  redirectUri: string;
}

/** `/authorize` の `validate-request` の後で使える値。 */
export interface AuthorizeAfterValidateRequest extends AuthorizeAfterResolveRedirectUri {
  /** クライアントが求めたスコープ。 */
  scopes: readonly string[];
  /** リクエストの `login_hint`。なければ undefined。 */
  loginHint: string | undefined;
  /** リクエストの `acr_values`（空白区切り）。なければ undefined。 */
  acrValues: string | undefined;
}

/** `/authorize` の `verify-id-token-hint` の後で使える値。 */
export interface AuthorizeAfterVerifyIdTokenHint extends AuthorizeAfterValidateRequest {
  /** 検証した `id_token_hint` が示すユーザー。なければ undefined。 */
  hintedSubject: string | undefined;
}

/** `/login` の `load-transaction` の後で使える値。 */
export interface LoginAfterLoadTransaction {
  /** 認可を求めるクライアントの ID。 */
  clientId: string;
  /** 応答を返すリダイレクト URI。 */
  redirectUri: string;
  /** クライアントが求めたスコープ。認める条件を満たさない `offline_access` は、`/authorize` で除いてある。 */
  scopes: readonly string[];
  /** リクエストの `login_hint`。なければ undefined。 */
  loginHint: string | undefined;
  /** リクエストの `acr_values`（空白区切り）。なければ undefined。 */
  acrValues: string | undefined;
}

/** `/login` の `authenticate-user` の後で使える値。 */
export interface LoginAfterAuthenticateUser extends LoginAfterLoadTransaction {
  /** 認証に使ったログイン方式の `id`。パスワードなら `password`。 */
  loginMethod: string;
  /** 認証したユーザー。 */
  subject: string;
}

/** `/login` の `record-login-failure` の後で使える値。 */
export interface LoginAfterRecordLoginFailure extends LoginAfterLoadTransaction {
  /** 残りの試行回数。0 ならロックアウトした。 */
  remainingAttempts: number;
}

/** `/login` の `establish-session` の後で使える値。 */
export interface LoginAfterEstablishSession extends LoginAfterAuthenticateUser {
  /** ユーザーが認証した時刻（Unix 時刻の秒）。 */
  authTime: number;
}

/** `/consent` の `load-transaction` の後で使える値。 */
export interface ConsentAfterLoadTransaction {
  /** 認可を求めるクライアントの ID。 */
  clientId: string;
  /** 応答を返すリダイレクト URI。 */
  redirectUri: string;
  /** クライアントが求めたスコープ。認める条件を満たさない `offline_access` は、`/authorize` で除いてある。 */
  scopes: readonly string[];
  /** リクエストの `login_hint`。なければ undefined。 */
  loginHint: string | undefined;
  /** リクエストの `acr_values`（空白区切り）。なければ undefined。 */
  acrValues: string | undefined;
}

/** `/consent` の `require-authenticated-subject` の後で使える値。 */
export interface ConsentAfterRequireAuthenticatedSubject extends ConsentAfterLoadTransaction {
  /** ログインしているユーザー。 */
  subject: string;
  /** ユーザーが認証した時刻（Unix 時刻の秒）。 */
  authTime: number;
}

/** `/consent` の `issue-authorization-code` の後で使える値。 */
export interface ConsentAfterIssueAuthorizationCode extends ConsentAfterRequireAuthenticatedSubject {
  /** ユーザーが許可したスコープ。 */
  grantedScopes: readonly string[];
}

/** `/token` の `parse-request` の後で使える値。 */
export interface TokenAfterParseRequest {
  /** リクエストの `grant_type`。まだ検証していない。 */
  grantType: string;
}

/** `/token` の `authenticate-client` の後で使える値。 */
export interface TokenAfterAuthenticateClient extends TokenAfterParseRequest {
  /** 認証したクライアントの ID。 */
  clientId: string;
  /** そのクライアントが要求してよいスコープ。制限がなければ undefined。 */
  clientScopes: readonly string[] | undefined;
}

/** `/token` の `validate-authorization-code-grant` の後で使える値。 */
export interface TokenAfterValidateAuthorizationCodeGrant extends TokenAfterAuthenticateClient {
  /** トークンに付くスコープ。 */
  scopes: readonly string[];
}

/** `/token` の `resolve-subject` の後で使える値。 */
export interface TokenAfterResolveSubject extends TokenAfterValidateAuthorizationCodeGrant {
  /** トークンの対象のユーザー。 */
  subject: string;
  /** ユーザーが認証した時刻（Unix 時刻の秒）。記録がなければ undefined。 */
  authTime: number | undefined;
}

/** `/token` の `decide-refresh-token-issuance` の後で使える値。 */
export interface TokenAfterDecideRefreshTokenIssuance extends TokenAfterResolveSubject {
  /** リフレッシュトークンを発行するなら true。 */
  issuesRefreshToken: boolean;
}

/** `/token` の `resolve-acr-amr` の後で使える値。 */
export interface TokenAfterResolveAcrAmr extends TokenAfterDecideRefreshTokenIssuance {
  /** トークンに入れる `acr`。`acrResolver` を渡していない OP では、クライアントが求めた値がそのまま入るので、認証の強さを確かめるのには使えない。なければ undefined。 */
  acr: string | undefined;
  /** ユーザーの認証の方法（`amr`）。記録がなければ undefined。 */
  amr: readonly string[] | undefined;
}

/** `/userinfo` の `resolve-access-token` の後で使える値。 */
export interface UserinfoAfterResolveAccessToken {
  /** アクセストークンを受け取ったクライアントの ID。 */
  clientId: string;
  /** アクセストークンの対象のユーザー。 */
  subject: string;
  /** アクセストークンのスコープ。 */
  scopes: readonly string[];
}

/** `/device` の `prepare-user-code-form` の後で使える値。 */
export interface DeviceAfterPrepareUserCodeForm {
  /** 処理の結果。`code_entry` はコードを入力する画面、`login` はログインの画面、`approval` は承認の画面を出す。`completed` は承認か拒否を記録した。`locked_out` はログインに失敗し続けたので、拒否を記録した。ほかは失敗。 */
  outcome: 'code_entry' | 'login' | 'approval' | 'completed' | 'invalid_user_code' | 'invalid_credentials' | 'locked_out' | 'session_required' | 'error';
  /** `outcome` が `completed` のとき、承認なら true、拒否なら false。ほかは undefined。 */
  approved: boolean | undefined;
}

/** `/ciba` の `prepare-device` の後で使える値。 */
export interface CibaAfterPrepareDevice {
  /** 処理の結果。`login` はログインの画面、`pending_requests` は承認を待つリクエストの一覧を出す。`completed` は承認か拒否を記録した。ほかは失敗。 */
  outcome: 'login' | 'pending_requests' | 'completed' | 'invalid_credentials' | 'invalid_decision' | 'locked_out' | 'session_required' | 'error';
  /** `outcome` が `completed` のとき、承認なら true、拒否なら false。ほかは undefined。 */
  approved: boolean | undefined;
}

/** `/logout` の `process-end-session-request` の後で使える値。 */
export interface LogoutAfterProcessEndSessionRequest {
  /** 処理の結果。`confirmation` は確認の画面を出す。`redirect` と `completed` はログアウトの処理を終えた（終えるセッションが無かったときも同じ）。`invalid_confirmation` は確認の値が正しくない。 */
  outcome: 'confirmation' | 'redirect' | 'completed' | 'invalid_confirmation';
}

/** `/session/check` の `check-message-origin` の後で使える値。 */
export interface CheckSessionAfterCheckMessageOrigin {
  /** メッセージの送り主が、クライアントのリダイレクト URI のオリジンなら true。 */
  isClientOrigin: boolean;
}

/** 足すルート。 */
export interface CustomRoute {
  /** OP のほかのルートと重ならない絶対パス。 */
  path: string;
  methods: readonly ('GET' | 'POST')[];
  run: (request: ProviderRequest) => EndpointResponse | Promise<EndpointResponse>;
}

/** ステップの名前ごとに、その直後に動かす関数を並べる。 */
export interface StepConfig {
  '/.well-known/openid-configuration'?: {
    /** 公開する署名アルゴリズムを集める */
    'collect-signing-algorithms'?: Insert<NoValues>;
    /** OP のメタデータを組み立てる */
    'build-metadata'?: Insert<NoValues>;
  };
  '/.well-known/oauth-authorization-server'?: {
    /** 公開する署名アルゴリズムを集める */
    'collect-signing-algorithms'?: Insert<NoValues>;
    /** OP のメタデータを組み立てる */
    'build-metadata'?: Insert<NoValues>;
  };
  '/.well-known/jwks.json'?: {
    /** 登録済みの署名鍵をすべて集める */
    'collect-public-keys'?: Insert<NoValues>;
    /** 公開鍵を JWK Set にまとめる */
    'export-jwks'?: Insert<NoValues>;
  };
  '/authorize'?: {
    /** 認可リクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** プッシュされた request_uri を展開する */
    'resolve-pushed-request'?: Insert<NoValues>;
    /** クライアントを特定する */
    'resolve-client'?: Insert<AuthorizeAfterResolveClient>;
    /** request_uri からリクエストオブジェクトを取得する */
    'fetch-request-uri'?: Insert<AuthorizeAfterResolveClient>;
    /** リクエストオブジェクトを検証し、その値で上書きする */
    'resolve-request-object'?: Insert<AuthorizeAfterResolveClient>;
    /** redirect_uri を確定し、エラーの返し先を決める */
    'resolve-redirect-uri'?: Insert<AuthorizeAfterResolveRedirectUri>;
    /** response_mode=query.jwt を解釈する */
    'resolve-jarm-response-mode'?: Insert<AuthorizeAfterResolveRedirectUri>;
    /** response_mode=form_post を解釈する */
    'resolve-form-post-response-mode'?: Insert<AuthorizeAfterResolveRedirectUri>;
    /** インプリシットフローをフラグメントで返す */
    'resolve-fragment-response-mode'?: Insert<AuthorizeAfterResolveRedirectUri>;
    /** リクエストのパラメータを検証する */
    'validate-request'?: Insert<AuthorizeAfterValidateRequest>;
    /** インプリシットフローのリクエストを検証する */
    'validate-implicit-request'?: Insert<AuthorizeAfterValidateRequest>;
    /** ハイブリッドフローのリクエストを検証する */
    'validate-hybrid-request'?: Insert<AuthorizeAfterValidateRequest>;
    /** 認可コードを束縛する鍵（dpop_jkt）を確かめる */
    'validate-dpop-jkt'?: Insert<AuthorizeAfterValidateRequest>;
    /** 認可トランザクションを作って保存する */
    'create-transaction'?: Insert<AuthorizeAfterValidateRequest>;
    /** ほかの値と併用された prompt=none を拒否する */
    'validate-prompt-combination'?: Insert<AuthorizeAfterValidateRequest>;
    /** id_token_hint を検証する */
    'verify-id-token-hint'?: Insert<AuthorizeAfterVerifyIdTokenHint>;
    /** prompt=none: 画面を出さずに認証する */
    'authenticate-silently'?: Insert<AuthorizeAfterVerifyIdTokenHint>;
    /** SSO: 有効な OP のセッションを再利用する */
    'reuse-session'?: Insert<AuthorizeAfterVerifyIdTokenHint>;
  };
  '/login'?: {
    /** 別オリジンからのフォーム POST を拒否する */
    'reject-cross-origin-post'?: Insert<NoValues>;
    /** Cookie が指すトランザクションを読み込む（GET と POST の両方で動く） */
    'load-transaction'?: Insert<LoginAfterLoadTransaction>;
    /** csrf_token をトランザクションと照合する */
    'validate-csrf-token'?: Insert<LoginAfterLoadTransaction>;
    /** 選ばれたログイン方式で、エンドユーザーを認証する */
    'authenticate-user'?: Insert<LoginAfterAuthenticateUser>;
    /** 失敗した試行を数える（ロックアウト） */
    'record-login-failure'?: Insert<LoginAfterRecordLoginFailure>;
    /** ログイン画面の表示内容を組み立てる（GET と POST の両方で動く） */
    'describe-login-screen'?: Insert<LoginAfterLoadTransaction>;
    /** ログインを終えるか、次の方式を求めるかを決める */
    'decide-login-completion'?: Insert<LoginAfterAuthenticateUser>;
    /** prompt=login: 既存のセッションを破棄する */
    'discard-session-for-fresh-login'?: Insert<LoginAfterAuthenticateUser>;
    /** ブラウザに OP のセッションを確立する */
    'establish-session'?: Insert<LoginAfterEstablishSession>;
    /** 認証したサブジェクトを同意のために保存する */
    'hand-off-to-consent'?: Insert<LoginAfterEstablishSession>;
  };
  '/consent'?: {
    /** 別オリジンからのフォーム POST を拒否する */
    'reject-cross-origin-post'?: Insert<NoValues>;
    /** Cookie が指すトランザクションを読み込む（GET と POST の両方で動く） */
    'load-transaction'?: Insert<ConsentAfterLoadTransaction>;
    /** 同意画面の表示内容を組み立てる */
    'describe-consent-screen'?: Insert<ConsentAfterLoadTransaction>;
    /** csrf_token をトランザクションと照合する */
    'validate-csrf-token'?: Insert<ConsentAfterLoadTransaction>;
    /** 明示的な承認を求める */
    'validate-decision'?: Insert<ConsentAfterLoadTransaction>;
    /** ログイン済みのサブジェクトを取り出す */
    'require-authenticated-subject'?: Insert<ConsentAfterRequireAuthenticatedSubject>;
    /** インプリシットフロー: トークンを直接発行する */
    'issue-implicit-response'?: Insert<ConsentAfterRequireAuthenticatedSubject>;
    /** ハイブリッドフロー: コードとトークンを発行する */
    'issue-hybrid-response'?: Insert<ConsentAfterRequireAuthenticatedSubject>;
    /** 認可コードを発行する */
    'issue-authorization-code'?: Insert<ConsentAfterIssueAuthorizationCode>;
    /** 同意とグラントを記録する */
    'record-consent'?: Insert<ConsentAfterIssueAuthorizationCode>;
  };
  '/token'?: {
    /** トークンリクエストを解析する */
    'parse-request'?: Insert<TokenAfterParseRequest>;
    /** DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す */
    'require-dpop-nonce'?: Insert<TokenAfterParseRequest>;
    /** クライアントを認証する */
    'authenticate-client'?: Insert<TokenAfterAuthenticateClient>;
    /** DPoP proof を検証し、トークンを束縛する鍵を決める */
    'verify-dpop-proof'?: Insert<TokenAfterAuthenticateClient>;
    /** 認可コードとリフレッシュトークンを束縛した鍵を確かめる */
    'validate-dpop-grant-binding'?: Insert<TokenAfterAuthenticateClient>;
    /** 送信者制約のないトークンの発行を断る */
    'require-sender-constraint'?: Insert<TokenAfterAuthenticateClient>;
    /** client_credentials グラントに応答する */
    'dispatch-client-credentials'?: Insert<TokenAfterAuthenticateClient>;
    /** ID-JAG を発行する（Cross-App Access） */
    'dispatch-id-jag-issuance'?: Insert<TokenAfterAuthenticateClient>;
    /** jwt-bearer グラントで ID-JAG を引き換える */
    'dispatch-id-jag-redemption'?: Insert<TokenAfterAuthenticateClient>;
    /** トークン交換 */
    'dispatch-token-exchange'?: Insert<TokenAfterAuthenticateClient>;
    /** device_code を引き換える */
    'dispatch-device-code'?: Insert<TokenAfterAuthenticateClient>;
    /** auth_req_id を引き換える（CIBA） */
    'dispatch-ciba'?: Insert<TokenAfterAuthenticateClient>;
    /** grant_type を検証する */
    'validate-grant-type'?: Insert<TokenAfterAuthenticateClient>;
    /** refresh_token グラントを検証する */
    'validate-refresh-token-grant'?: Insert<TokenAfterAuthenticateClient>;
    /** authorization_code グラントを検証する */
    'validate-authorization-code-grant'?: Insert<TokenAfterValidateAuthorizationCodeGrant>;
    /** 署名鍵を選ぶ */
    'select-signing-keys'?: Insert<TokenAfterValidateAuthorizationCodeGrant>;
    /** サブジェクト、auth_time、nonce を取り出す */
    'resolve-subject'?: Insert<TokenAfterResolveSubject>;
    /** リフレッシュトークンを発行するか決める */
    'decide-refresh-token-issuance'?: Insert<TokenAfterDecideRefreshTokenIssuance>;
    /** トークンに含める acr と amr を決める */
    'resolve-acr-amr'?: Insert<TokenAfterResolveAcrAmr>;
    /** アクセストークンを発行する */
    'issue-access-token'?: Insert<TokenAfterResolveAcrAmr>;
    /** ID トークンを発行する */
    'issue-id-token'?: Insert<TokenAfterResolveAcrAmr>;
    /** アクセストークンのレコードを保存する */
    'persist-access-token'?: Insert<TokenAfterResolveAcrAmr>;
    /** リフレッシュトークンを発行して保存する */
    'issue-refresh-token'?: Insert<TokenAfterResolveAcrAmr>;
    /** 古いリフレッシュトークンを失効させる */
    'revoke-rotated-refresh-token'?: Insert<TokenAfterResolveAcrAmr>;
    /** トークンレスポンスのボディを組み立てる */
    'build-token-response'?: Insert<TokenAfterResolveAcrAmr>;
  };
  '/userinfo'?: {
    /** DPoP のチャレンジを並べ、DPoP スキームのアクセストークンを読んで DPoP proof を検証する */
    'read-dpop-access-token'?: Insert<NoValues>;
    /** Bearer トークンを読み取る */
    'parse-access-token'?: Insert<NoValues>;
    /** アクセストークンを取得して検証する */
    'resolve-access-token'?: Insert<UserinfoAfterResolveAccessToken>;
    /** トークンを束縛した鍵と提示の仕方を照らし合わせる */
    'verify-dpop-access-token'?: Insert<UserinfoAfterResolveAccessToken>;
    /** トークンで開示できるクレームを決める */
    'resolve-claims'?: Insert<UserinfoAfterResolveAccessToken>;
    /** レスポンスを組み立てる（JSON か署名付き JWT） */
    'build-response'?: Insert<UserinfoAfterResolveAccessToken>;
  };
  '/introspect'?: {
    /** イントロスペクションリクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** コンフィデンシャルクライアントを認証する */
    'authenticate-client'?: Insert<NoValues>;
    /** 提示されたトークンを取得する */
    'resolve-token'?: Insert<NoValues>;
    /** トークンの情報をまとめる（有効かどうか） */
    'build-response'?: Insert<NoValues>;
    /** 求められたら署名付き JWT で応答する */
    'sign-response'?: Insert<NoValues>;
  };
  '/revoke'?: {
    /** 失効リクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** クライアントを認証する */
    'authenticate-client'?: Insert<NoValues>;
    /** 提示されたトークンを取得する */
    'resolve-token'?: Insert<NoValues>;
    /** トークンと同じグラントのトークンを失効させる */
    'revoke-token'?: Insert<NoValues>;
  };
  '/par'?: {
    /** プッシュされた認可リクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す */
    'require-pushed-dpop-nonce'?: Insert<NoValues>;
    /** プッシュしたクライアントを認証する */
    'authenticate-client'?: Insert<NoValues>;
    /** プッシュした認可リクエストを DPoP の鍵に束縛する */
    'bind-pushed-dpop-key'?: Insert<NoValues>;
    /** /authorize と同じ規則でリクエストを検証する */
    'validate-request'?: Insert<NoValues>;
    /** 新しい request_uri でリクエストを保存する */
    'store-request'?: Insert<NoValues>;
  };
  '/register'?: {
    /** 登録してよいリクエストか確かめる */
    'verify-initial-access-token'?: Insert<NoValues>;
    /** メディアタイプと本文の大きさを確かめる */
    'check-request-headers'?: Insert<NoValues>;
    /** JSON のメタデータを読み取る */
    'parse-request'?: Insert<NoValues>;
    /** ソフトウェアステートメントを検証して適用する */
    'verify-software-statement'?: Insert<NoValues>;
    /** メタデータを検証してクライアントを組み立てる */
    'validate-metadata'?: Insert<NoValues>;
    /** dpop_bound_access_tokens を検証して登録する */
    'validate-dpop-client-metadata'?: Insert<NoValues>;
    /** post_logout_redirect_uris を検証して登録する */
    'validate-post-logout-redirect-uris'?: Insert<NoValues>;
    /** バックチャネルのログアウトのメタデータを検証して登録する */
    'validate-backchannel-logout-metadata'?: Insert<NoValues>;
    /** フロントチャネルのログアウトのメタデータを検証して登録する */
    'validate-frontchannel-logout-metadata'?: Insert<NoValues>;
    /** 登録数の上限を確かめてクライアントを保存する */
    'store-client'?: Insert<NoValues>;
  };
  '/device_authorization'?: {
    /** デバイス認可リクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** クライアントを認証する */
    'authenticate-client'?: Insert<NoValues>;
    /** 登録済みのグラントとスコープを検証する */
    'validate-request'?: Insert<NoValues>;
    /** device_code と user_code を発行する */
    'issue-device-code'?: Insert<NoValues>;
  };
  '/device'?: {
    /** ユーザーコードの入力フォームを用意する */
    'prepare-user-code-form'?: Insert<DeviceAfterPrepareUserCodeForm>;
    /** user_code を照合し、このブラウザを結び付ける */
    'submit-user-code'?: Insert<DeviceAfterPrepareUserCodeForm>;
    /** このブラウザでエンドユーザーをログインさせる */
    'submit-login'?: Insert<DeviceAfterPrepareUserCodeForm>;
    /** デバイスを承認または拒否する */
    'submit-decision'?: Insert<DeviceAfterPrepareUserCodeForm>;
  };
  '/backchannel_authentication'?: {
    /** バックチャネル認証リクエストを解析する */
    'parse-request'?: Insert<NoValues>;
    /** クライアントを認証する */
    'authenticate-client'?: Insert<NoValues>;
    /** 要求されたスコープを登録内容と照合する */
    'validate-client-scope'?: Insert<NoValues>;
    /** login_hint のユーザーで保留リクエストを作る */
    'create-request'?: Insert<NoValues>;
  };
  '/ciba'?: {
    /** 保留中のリクエストを並べるか、ログインを始める */
    'prepare-device'?: Insert<CibaAfterPrepareDevice>;
    /** このブラウザでエンドユーザーをログインさせる */
    'submit-login'?: Insert<CibaAfterPrepareDevice>;
    /** 保留中のリクエストを承認または拒否する */
    'submit-decision'?: Insert<CibaAfterPrepareDevice>;
  };
  '/logout'?: {
    /** id_token_hint を検証し、確認の要否を決める（GET と POST の両方で動く） */
    'process-end-session-request'?: Insert<LogoutAfterProcessEndSessionRequest>;
    /** 確認済み: セッションを終える */
    'approve-logout'?: Insert<LogoutAfterProcessEndSessionRequest>;
  };
  '/session/check'?: {
    /** check_session_iframe のページを返す */
    'render-check-session-page'?: Insert<NoValues>;
    /** メッセージの送り主がクライアントのオリジンかを確かめる */
    'check-message-origin'?: Insert<CheckSessionAfterCheckMessageOrigin>;
  };
  routes?: readonly CustomRoute[];
}

/** 設定をそのまま返す。書いた位置から、関数の引数の型が決まる。 */
export function defineSteps(config: StepConfig): StepConfig {
  return config;
}

/**
 * 1 つの位置の関数を順に動かし、応答を返した関数があれば、その応答を返す。生成したコードが呼ぶ。
 *
 * 関数が返した値は `results` に入れ、後の関数に渡す。
 *
 * @throws `canRespond` のない関数が `status` を持つオブジェクトを返したとき。応答のつもりで返した値を見過ごすと、断るはずのリクエストが先へ進むためである。
 */
export async function runSteps<Values extends object>(
  functions: Insert<Values> | undefined,
  values: Values,
  results: StepResults,
): Promise<EndpointResponse | undefined> {
  for (const entry of functions ?? []) {
    const canRespond = typeof entry !== 'function' && entry.canRespond;
    const returned = await (typeof entry === 'function' ? entry({ ...values, results }) : entry.run({ ...values, results }));
    if (returned === undefined || returned === null) continue;
    if (typeof returned !== 'object') throw new Error('steps.config.ts: a function must return an object or nothing');
    if (!('status' in returned)) Object.assign(results, returned);
    else if (!canRespond) throw new Error('steps.config.ts: a function that returns a response needs canRespond: true');
    else return checkedResponse(returned as EndpointResponse);
  }
  return undefined;
}

/**
 * 関数が返した応答を、送れる形かを確かめて返す。
 *
 * `text` は文字列にそろえる。Hono の `html` が返す HTML は、文字列ではなく String オブジェクトである。
 *
 * @throws `status` が 200 から 599 の整数でないとき。`Response.json()` などで作った Fetch API の `Response` のとき（ヘッダーと本文を読めない）。
 */
export function checkedResponse(response: EndpointResponse): EndpointResponse {
  const { status, text } = response;
  const isText = typeof text === 'string' || (text as unknown) instanceof String;
  if (Number.isInteger(status) && status >= 200 && status <= 599 && (text === undefined || isText)) {
    return isText ? { ...response, text: String(text) } : response;
  }
  throw new Error('steps.config.ts: a response is { status, headers, body }, with a number from 200 to 599 as its status');
}
