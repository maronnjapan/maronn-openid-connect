## processBackchannelAuthenticationRequest

認証リクエストを検証して保存し、`auth_req_id` を返す。

呼び出し側は、クライアント認証を済ませたクライアントを `client` に渡す。
生成されたコードでは、共通のパイプラインでクライアントを認証する。

検証は仕様書の検証順序に合わせて、クライアント、`request` パラメータ、ヒントの規則、`scope`、`binding_message`、`requested_expiry`、`login_hint` からのユーザーの特定、ユーザーごとの保留中のリクエスト数の順に行い、最初に満たさなかった検証のエラーを投げる。

すべての検証を通ると、状態が `pending` のレコードを作ってストアに保存し、成功レスポンスのボディ（`auth_req_id`、`expires_in`、`interval`）を返す。
`auth_req_id` は、32 バイト（256 ビット）の乱数を base64url で表した値である。

@spec CIBA Core 1.0 §7.1
@spec CIBA Core 1.0 §7.2
@spec CIBA Core 1.0 §7.3
@throws {BackchannelAuthenticationError} `unauthorized_client`: パブリッククライアント、CIBA のグラントタイプを登録していないクライアント、`poll` 以外の配信モードを登録したクライアントのとき。
@throws {BackchannelAuthenticationError} `invalid_request`: `request` パラメータがある、値のあるヒントが 1 つでない、ヒントが `login_hint` でない、`scope` がない、`requested_expiry` が正の整数でない、保留中のリクエストが上限に達している、のどれかに当たるとき。
@throws {BackchannelAuthenticationError} `invalid_scope`: `scope` に `openid` がないとき。
@throws {BackchannelAuthenticationError} `invalid_binding_message`: `binding_message` が空文字列か、長さが 100 を超えるか、制御文字を含むとき。
@throws {BackchannelAuthenticationError} `unknown_user_id`: `login_hint` からユーザーを特定できないとき。

[^1]: 同じユーザー宛ての保留中のリクエストを取得し、数が上限に達していれば例外を投げる。大量の依頼で承認画面が埋まるのを防ぐための、設計上の判断である。CIBA Core 1.0 にはこの場合のエラーコードがないので、終端を示唆しない `invalid_request` に固定の文言を付けて投げる。
[^2]: `acr_values` は参考値として保存するだけで、要求された `acr` を満たせなくても拒否しない。発行する ID トークンの `acr` と `amr` は、既存の `acrResolver` が決める。

## validateCibaClient

クライアントが CIBA を使えることを確かめる。

認証方式が `none` のパブリッククライアントは拒否する。
CIBA §7.1 はクライアント認証を必須（MUST）とし、`none` のクライアントは認証できないためである。

登録したグラントタイプ（`grantTypes`）に {@link CIBA_GRANT_TYPE} がないクライアントも拒否する（RFC 6749 §5.2）。
`TokenClientInfo.grantTypes` の既定は `['authorization_code']` なので、CIBA を使うクライアントはこの URN を明示して登録する必要がある。

`poll` 以外のトークンの配信モードを登録したクライアントも拒否する。
この OP はディスカバリーで `backchannel_token_delivery_modes_supported: ['poll']` だけを公開しているためである。
配信モード（`backchannelTokenDeliveryMode`）を設定していないクライアントは `poll` とみなす。

@spec CIBA Core 1.0 §7.1
@spec RFC 6749 §5.2
@throws {BackchannelAuthenticationError} `unauthorized_client`: パブリッククライアント、CIBA のグラントタイプを登録していないクライアント、`poll` 以外の配信モードを登録したクライアントのとき。

## rejectSignedRequest

`request` パラメータを `invalid_request` で拒否する。

この OP は、署名付きの認証リクエスト（CIBA §7.1.1）を受け付けない。
`request` パラメータがあれば、値が空文字列でも拒否する。

@spec CIBA Core 1.0 §7.1.1
@throws {BackchannelAuthenticationError} `invalid_request`: `request` パラメータがあるとき。

## extractLoginHint

ヒントの規則を確かめ、`login_hint` の値を返す。

3 つのヒント（`login_hint`、`id_token_hint`、`login_hint_token`）のうち、値が空でないものはちょうど 1 つでなければならない（CIBA §7.1 の REQUIRED）。
0 個か 2 個以上なら `invalid_request` を投げる（CIBA §7.2 の MUST）。

この OP が対応するヒントは `login_hint` だけである。
`id_token_hint` か `login_hint_token` だけを提示されたときは、ヒントの種類に対応していないとして、固定の文言の `invalid_request` を投げる。
`unknown_user_id`（CIBA §13）は「ヒントからユーザーを特定できない」場合のコードであり、ヒントの種類に対応していないのはリクエストの形式の誤りに当たるので、使わない。

@spec CIBA Core 1.0 §7.1
@spec CIBA Core 1.0 §7.2
@spec CIBA Core 1.0 §13
@throws {BackchannelAuthenticationError} `invalid_request`: 値のあるヒントが 1 つでないとき、または `login_hint` 以外のヒントだけを提示されたとき。

[^3]: `presented` の判定を通っているので、`login_hint` の値は空文字列ではない。

## validateCibaScope

`scope` を検証し、重複を除いた値の配列を返す。

CIBA §7.1 は、`scope` に `openid` を含めることを求める（CIBA は OpenID Connect の拡張である）。
認可エンドポイントとデバイス認可は `openid` のないリクエストも OAuth 2.0 のリクエストとして受け付けられるが、CIBA は仕様が `openid` を求めるので、設定によらず `scope` と `openid` を必須にする。
`scope` がないか空白だけなら `invalid_request` を、`openid` を含まなければ `invalid_scope` を投げる。

値は空白で区切り、重複は最初に現れたものだけを残す。
この扱いはデバイス認可グラントと同じである。

@spec CIBA Core 1.0 §7.1
@throws {BackchannelAuthenticationError} `invalid_request`: `scope` がないか空白だけのとき。
@throws {BackchannelAuthenticationError} `invalid_scope`: `scope` に `openid` がないとき。

## applyOfflineAccessPolicy

`scope` から許可しない `offline_access` を除いて返す。

許可条件を満たさない `offline_access` は、エラーにせず無視する（OIDC Core 1.0 §11）。
CIBA では認証デバイスの承認画面での承認がそのまま明示的な同意になるので、許可条件は「`refresh-token` 機能が有効である」と「クライアントがグラントタイプ `refresh_token` を登録している」の 2 つだけである。
この規則はデバイス認可グラントと同じである。

両方を満たせば `scope` をそのまま返し、満たさなければ `offline_access` を除いた新しい配列を返す。

@spec OIDC Core 1.0 §11

## validateBindingMessage

`binding_message` を検証し、そのまま返す。

`binding_message` がなければ `undefined` を返す。
長さが 1 以上 {@link BINDING_MESSAGE_MAX_LENGTH}（100）以下でないか、制御文字（U+0000〜U+001F と U+007F）を含めば、`invalid_binding_message` を投げる（CIBA §13）。
長さは `length`（UTF-16 の符号単位の数）で数える。

承認画面に表示する値なので、表示するときのエスケープに加えて、ここで制御文字を拒否する。

@spec CIBA Core 1.0 §7.1
@spec CIBA Core 1.0 §13
@throws {BackchannelAuthenticationError} `invalid_binding_message`: 空文字列のとき、長さが 100 を超えるとき、または制御文字を含むとき。

## resolveExpiresIn

`requested_expiry` を検証し、有効期間（秒）を返す。

`requested_expiry` がなければ、設定の `authReqIdExpiresIn` を返す。
あれば、30 以上 `authReqIdExpiresIn` 以下の範囲に収めた値を返す。
CIBA §7.1 は値に正の整数を求め、OP がこの値を使ってもよい（MAY）としており、範囲に収めて使うのはこの実装の設計上の判断である。

受け付けるのは 10 進の数字だけからなる 1 以上の値で、小数、符号、指数表記は `invalid_request` で拒否する。

@spec CIBA Core 1.0 §7.1
@throws {BackchannelAuthenticationError} `invalid_request`: `requested_expiry` が 10 進の数字だけからなる正の整数でないとき。

## resolveSubject

`login_hint` が指すユーザーのサブジェクトを返す。

`resolveUser` が `null` を返したときも例外を投げたときも、同じ固定の文言の `unknown_user_id` を投げる（CIBA §13）。
ユーザーがいないのか、リゾルバが失敗したのかを、応答から区別できないようにするためである。

@spec CIBA Core 1.0 §13
@throws {BackchannelAuthenticationError} `unknown_user_id`: ユーザーを特定できないとき。
