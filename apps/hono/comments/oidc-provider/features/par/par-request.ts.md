## PushedAuthorizationRequestContext.verifyClientCredential

resolveParClient が返したクライアントと、提示された認証情報（`presented`）を検証する。

## PushedAuthorizationRequestContext.now

現在時刻。テストと決定的な期限計算のために注入できる

## assertParExpiresInSeconds

有効期間が 5〜600 秒の整数でなければ例外を投げる。

検証するのは `request_uri` の有効期間（秒）で、範囲は RFC 9126 §2.2 が典型的な値として挙げる 5〜600 秒である。
生成されたコードは設定を読み込むとき（起動時）にこの関数を呼び、範囲外の設定では、リクエストを処理する前に失敗させる。

@throws {RangeError} 5〜600 の整数でないとき
@spec RFC 9126 §2.2

## rejectForbiddenParParams

`request_uri` か `request` があれば例外を投げる。

どちらも、PAR のリクエストボディに含めてはならないパラメータとして拒否する。
- `request_uri` は、PAR のリクエストに含めてはならない（RFC 9126 §2.1 の MUST NOT）。
- 署名付きの要求を使う場合は、先に resolvePushedRequestObject で検証した値だけを渡す。

@throws {ParError} `invalid_request`: `request_uri` か `request` が含まれるとき
@spec RFC 9126 §2.1

## resolveParClient

PAR のリクエストを送ったクライアントと、提示された認証情報を返す。

認証の規則はトークンエンドポイントと同じである（RFC 9126 §2.1）。
ボディからは `client_id`、`client_secret`、`client_assertion_type`、`client_assertion` だけを使い、認証情報の取り出し、クライアントの取得、認証方式の照合を、core の {@link extractClientCredentials}、{@link resolveAuthenticatedTokenClient}、{@link validateClientAuthMethod} の順に任せる。
認証情報そのもの（シークレット、`private_key_jwt` のクライアントアサーション）は確かめないので、呼び出し側が返った `presented` を検証する（OIDC Core 1.0 §9）。
そのため、次の規則もトークンエンドポイントと同じになる:
- `Authorization` ヘッダーは `Basic` スキームだけを認証に使う。
  ほかのスキームのヘッダー（ゲートウェイが付ける `Bearer` など）は無視し、ボディの認証情報で認証する。
- 空文字列の `client_secret` は、送られなかったものとして扱う（RFC 6749 §3.2）。
- `Basic` ヘッダーと、ボディの空でない `client_secret` やクライアントアサーションを一緒に送ると、複数の認証方式を使ったとして `invalid_request` にする（OAuth 2.1 §2.3）。
- ボディの `client_id`（RFC 9126 §2.1 で認可リクエストのパラメータとして必須）を `Basic` ヘッダーと一緒に送ったときは、core が `Basic` ヘッダーのクライアント ID と一致することを確かめる。
  `request_uri` は、PAR のリクエストを送ったクライアントに結び付くためである（RFC 9126 §2.2）。

`authorizationHeader` には `Authorization` ヘッダーの値を渡し、ヘッダーが無ければ空文字を渡す。
`mutualTls` には、呼び出し側がリクエストの TLS のクライアント証明書でクライアントを認証した結果を渡す（RFC 8705 §2）。
証明書で認証していないリクエストでは省略する。core は、ほかの認証情報を送っていないリクエストで、その結果が `client_id` のクライアントのものなら、その方式を使われた方式とする。
core が投げた `TokenError` は {@link toParError} で `ParError` に変換して投げ、それ以外の例外はそのまま投げる。

@throws {ParError} `invalid_client`: クライアント ID がないとき、クライアントが登録されていないとき、登録していない方式で認証したとき
@throws {ParError} `invalid_request`: 複数の認証方式を使ったとき、ボディの `client_id` が `Basic` ヘッダーと食い違うとき
@spec RFC 9126 §2.1
@spec OIDC Core 1.0 §9
@spec RFC 8705 §2

## validatePushedAuthorizationParams

パラメータを認可エンドポイントと同じ規則で検証する。

認可サーバーは、PAR のリクエストを、認可エンドポイントに送られた認可リクエストと同じように検証しなければならない（RFC 9126 §2.1 の MUST）。

認可エンドポイントの生成されたコードと同じ順序で core の関数を呼び、パラメータを拒否する検証だけをする。
`scope` の絞り込みのように値を組み立てる処理は、`request_uri` を展開した後に認可エンドポイントが行う。
署名付きの要求では、検証したクレームだけを使う。

core が投げた `AuthorizationError` と `TokenError` は {@link ParError} に変換して投げ、リダイレクトはしない（RFC 9126 §2.3）。
core の `request_not_supported` のように PAR にないエラーコードは、`invalid_request` になる。
それ以外の例外（クライアントのリゾルバが投げた例外など）は、変換せずにそのまま投げる。

@throws {ParError} パラメータの検証に失敗したとき
@spec RFC 9126 §2.1
@spec RFC 9126 §2.3

## createPushedAuthorizationRecord

`request_uri` を発行し、レコードを保存して返す。

`request_uri` は、URN の接頭辞に、32 バイトの暗号論的な乱数を base64url にした参照値を付けた値である（RFC 9126 §2.2、§7.1）。
有効期限は、作成時刻（`now`、既定は現在時刻）に `expiresInSeconds`（既定は 60 秒）を足した時刻である。
`expiresInSeconds` は {@link assertParExpiresInSeconds} で検証する。

`params` の `client_id` は認証したクライアントの値（`clientId`）で置き換えて保存し、クライアント認証のパラメータ（`client_secret`、`client_assertion`、`client_assertion_type`）は保存しない。
保存しないのは、シークレットがストアに残り（ログやバックアップにも残り）、認可エンドポイントで展開したパラメータにも混ざるのを防ぐためである。
認証は保存の前に済んでいるので、保存しておく必要もない。
呼び出し側が渡したオブジェクトは変更しない。

@throws {RangeError} `expiresInSeconds` が 5〜600 の整数でないとき
@spec RFC 9126 §2.2

## buildPushedAuthorizationResponse

レコードから 201 レスポンスのボディを組み立てて返す。

`requestUri` にはレコードの `requestUri` を、`expiresIn` には有効期限と作成時刻の差を秒に丸めた値を入れる。

@spec RFC 9126 §2.2

## handlePushedAuthorizationRequest

PAR のリクエストを処理し、レスポンスのボディを返す。

次の処理を、この順に行う。
1. 禁止されたパラメータを拒否する（{@link rejectForbiddenParParams}）。
2. クライアントと、提示された認証情報を決める（{@link resolveParClient}）。
3. 提示された認証情報を、呼び出し側が渡した `verifyClientCredential` で検証する。投げた `TokenError` は {@link toParError} で `ParError` にする。
4. パラメータを検証する（{@link validatePushedAuthorizationParams}）。
5. レコードを保存する（{@link createPushedAuthorizationRecord}）。クライアント認証のパラメータは保存しない。
6. レスポンスを組み立てる（{@link buildPushedAuthorizationResponse}）。

`verifyClientCredential` が OAuth のエラー（`TokenError`、`AuthorizationError`）以外の例外を投げたときは、その例外をそのまま投げ、レコードは保存しない。

生成されたコードは、通常この関数を使わずに、それぞれの関数を順に呼ぶ。
検証を差し替えたり取り除いたりできるようにするためである。

@throws {ParError} どれかの処理が失敗したとき（`verifyClientCredential` が `invalid_client` の `TokenError` を投げたときは、401 の `invalid_client`）
@throws {RangeError} `expiresInSeconds` が 5〜600 の整数でないとき
@spec RFC 9126 §2
@spec OIDC Core 1.0 §9

[^1]: `client_id` を、認証したクライアントの値に置き換えてから検証する。ボディに `client_id` がないときも、検証で `client_id` を使えるようにするためである。

## toParError

core のエラーを `ParError` に変換して返す。

`ParError` はそのまま返し、`TokenError` と `AuthorizationError` は、エラーコードを変換し、説明（`errorDescription`）を引き継いだ `ParError` にする。
それ以外の例外は、変換せずにそのまま返す。
呼び出し側はそれをそのまま投げるので、例外は失われず、500 として扱われる。
{@link resolveParClient} の後に行う認証情報の検証（シークレットの照合や `private_key_jwt` のクライアントアサーションの検証）のエラーも、これで PAR のエラーにする。
その検証を呼ぶのは、生成コードの PAR のステップ（Hono などの `authenticate-client` ステップと Next.js の PAR のルート）と、{@link handlePushedAuthorizationRequest} が呼ぶ `verifyClientCredential` である。

@spec RFC 9126 §2.3

## toParErrorCodeFromToken

`TokenError` のコードを PAR 用に変換して返す。

`invalid_client`、`unauthorized_client`、`invalid_scope` は同じコードを返し、それ以外（`invalid_grant`、`unsupported_grant_type` など）はすべて `invalid_request` にする。

@spec RFC 9126 §2.3

## toParErrorCodeFromAuthorization

`AuthorizationError` のコードを PAR 用に変換して返す。

`invalid_scope`、`unauthorized_client`、`unsupported_response_type` は同じコードを返し、それ以外（`login_required` などのユーザーの操作が必要なことを示すコードや、`invalid_request_object` など）はすべて `invalid_request` にする。

@spec RFC 9126 §2.3

[^2]: 残りのコードは、すべて `invalid_request` にする。RFC 9126 §2.3 は PAR 固有のエラーコードを追加していない。認可エンドポイント固有の、ユーザーの操作が必要なことを示すコード（`login_required` など）は、PAR のリクエストの検証では発生しない。

## resolvePushedRequestObject

認証済みのクライアントが PAR で渡した JAR の署名、宛先と有効期間を確かめる。
署名の外から認可パラメーターを補わず、検証後は通常の PAR と同じ処理へ渡す。

@spec RFC 9126 §3
@spec FAPI 2.0 Message Signing §5.3.1
