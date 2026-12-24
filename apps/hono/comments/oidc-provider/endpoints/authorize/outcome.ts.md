## isAuthorizationRequestParams

`client_id` が文字列のオブジェクトなら `true` を返す。

`true` のとき、引数の型を `AuthorizationRequestParams` に絞る。
確かめるのは `client_id` だけで、PKCE のパラメータは後で core の関数が検証する。
そのため、OIDF の適合性テストとの互換モード（`allowNonPkceAuthorizationCodeFlow`）では、PKCE のパラメータを省いたリクエストを意図して通せる。

## buildErrorResponse

エラーの認可レスポンスを組み立てて返す。

レスポンスには `error`、`error_description`、`state` を入れる。
`errorDescription` は省略でき、渡されたときは RFC 6749 §5.2 が許す文字以外を `?` に置き換えてから使う。
説明文にリクエストの値が入っても、制御文字などをレスポンスに紛れ込ませないためである。

`responseMode` が無ければ、値のあるパラメータをリダイレクト URI のクエリに設定し、`iss` も設定する（RFC 9207 §2）。
クライアントは `iss` で、レスポンスを作った発行者を確かめられる。

リクエストが機能のレスポンスモードを求めていたとき（`responseMode` があるとき）は、同じパラメータをそのモードで返す。
例えば JARM では、パラメータを一つの JWT に入れて署名し、その JWT の `iss` クレームで発行者を示す（RFC 9700 §2.1 は、発行者を示す仕組みとして JARM を認めている）。
`form_post` のレスポンスモードでは、`iss` を含むパラメータを HTML のフォームからブラウザに送らせる。

@spec OIDC Core 1.0 §3.1.2.6
@spec RFC 6749 §4.1.2.1

[^1]: 説明文の、RFC 6749 §5.2 が許す文字以外を `?` に置き換える。どのレスポンスモードで返す場合も、置き換えはここで一度だけ行う。

## buildSuccessResponse

認可コードを含む認可レスポンスを組み立てて返す。

レスポンスには `code` と `state` を入れる。
`extraParameters` は、機能が成功の認可レスポンスに足すパラメーター（Session Management の `session_state` など、`sessionResponseExtrasOf()`）で、`code` と `state` の前に置く。
機能が `code` や `state` と同じ名前を返しても、`code` と `state` の値は変わらない。
`responseMode` が無ければ、値のあるパラメータをリダイレクト URI のクエリに設定し、`iss` も設定する。
リクエストが機能のレスポンスモードを求めていたとき（`responseMode` があるとき）は、同じパラメータをそのモードで返す。

@spec OIDC Core 1.0 §3.1.2.5
@spec RFC 9207 §2
@spec OpenID Connect Session Management 1.0 §2
