## ClientResolver.findClient

`clientId` の登録済みクライアントの情報を返す。

## defaultIsOfflineAccessGranted

明示的な同意があり、クライアントが refresh_token グラントを許可されたときだけ offline_access を許可する。

独立した 2 軸の AND を取る。

1. OIDC Core 1.0 §11 が明示する**エンドユーザーの同意**（`prompt=consent`）
2. RFC 7591 §2 / OIDC Dynamic Client Registration 1.0 §2 の**クライアント登録上の権限**
   （`grant_types` に `refresh_token` を含むこと。既定は `["authorization_code"]`）

2 を見ないと、`refresh_token` grant を登録していないクライアントへ Refresh Token を
発行してしまう。その Refresh Token は `validateClientGrantType` が
`unauthorized_client` で拒否するため一度も使えず、クライアントに長期資格情報を
保存させるだけになる（RFC 9700 §4.14）。しかも失敗するのは発行時ではなく
クライアントが実際に更新を試みた時点なので、設定ミスの発見が遅れる。

## matchRedirectUri

`redirect_uri` が登録済みなら true を返す。

まず、登録済みの URI と文字列として完全に一致するかを比べる（RFC 3986 §6.2.1 の単純な文字列比較）。
一致しなければ、パブリッククライアント（ネイティブアプリなど）に限り、ループバックアドレスの URI をポート番号の違いを無視して比べる。
このときは、どちらのホストもループバックアドレスで、スキーム、ホスト名、パス、クエリがすべて一致する必要がある。
コンフィデンシャルクライアントと、`clientType` を指定していないクライアントには、安全側に倒して完全一致だけを認める（OAuth 2.1 §10.3.3）。

@spec RFC 3986 §6.2.1
@spec OAuth 2.1 §10.3.3

[^1]: まず、登録済みの URI と完全に一致するかを比べる。
[^2]: ループバックのポート番号の違いを許すのは、パブリッククライアントに限る。
[^3]: ループバックアドレスなら、ポート番号の違いを無視して比べる。

## validateRegisteredRedirectUris

登録済みの `redirect_uri` が安全かを検査する。

`ClientResolver` が返した URI を一つずつ検査し、次のどれかに当てはまると `server_error` の `AuthorizationError` を投げる:
- フラグメント（`#`）を含む。`redirect_uri` はフラグメントを含んではならない（OIDC Core 1.0 §3.1.2.1）。
- スキームがない。
- スキームが危険なもの（`javascript:`、`data:`、`file:`、`vbscript:`、`blob:`）である（OAuth 2.0 Security BCP、RFC 8252 §8.5）。
- スキームが `http:` で、URL として解析できないか、ホストがループバックアドレスでない（OIDC Core 1.0 §3.1.2.1、RFC 8252 §8.4）。

登録の設定ミスを早く見つけるための検査であり、エラーはリダイレクトで返さない。

@spec OIDC Core 1.0 §3.1.2.1
@spec OAuth 2.0 Security BCP
@spec RFC 8252 §8.5
@spec RFC 8252 §8.4

[^4]: 先頭から最初の `:` までをスキームとして取り出し、小文字にする。
[^5]: `http://` は、ホストがループバックアドレス（`localhost`、`127.0.0.0/8`、`[::1]`）でなければ拒否する。

## resolveRedirectUri

使う `redirect_uri` を決めて返す。

リクエストに `redirect_uri` があれば、登録済みの URI と照合し、一致すればその値を返す。
リクエストにないときは、登録済みの URI が一つならそれを返す。
次のときは、リダイレクトしない `invalid_request` の `AuthorizationError` を投げる:
- リクエストの `redirect_uri` がフラグメント（`#`）を含む。
- リクエストの `redirect_uri` が登録済みの URI のどれとも一致しない。
- リクエストに `redirect_uri` がなく、登録済みの URI が一つでない（ないか、複数ある）。

[^6]: フラグメントを含む `redirect_uri` を拒否する。
[^7]: 登録済みの URI と照合する。
[^8]: `redirect_uri` が省略されていれば、登録済みの URI が一つのときだけそれを使う。
[^9]: 登録済みの URI が一つでなければ（複数あるときなど）、`redirect_uri` は省略できない。

## resolveAuthorizationRedirectUri

認可リクエストの `redirect_uri` を決めて返す。

リクエストに `redirect_uri` があれば、クライアントの登録済みの URI と照合する（RFC 3986 §6.2.1 の単純な文字列比較）。
ループバックアドレスのポート番号の違いを許すのは、パブリッククライアントだけである。
リクエストにないときは、登録済みの URI が一つならそれを使い、そうでなければエラーにする。
照合は `resolveRedirectUri()` が行う。

このステップより前のエラーは、リダイレクト先を信頼できないので、リダイレクトせずに投げる。
このステップで決めた `redirect_uri` を、以降のステップにエラーのリダイレクト先として渡す。

@spec RFC 3986 §6.2.1

## validatePromptParameter

`prompt` パラメータがあれば検証して値の配列を返す。

`prompt` がなければ `undefined` を返す。
あれば値を空白で分け、`none`、`login`、`consent`、`select_account` 以外の値があるときと、`none` をほかの値と併用しているときは、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OIDC Core 1.0 §3.1.2.1

## validatePrompt

`prompt` の値を検証し、配列にして返す。

値を空白で分け（`parsePromptValues()`）、定義済みの値だけであること（`validatePromptValues()`）と、`none` をほかの値と併用していないこと（`validatePromptNoneNotCombined()`）を確かめる。
どちらかに反すると、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OIDC Core 1.0 §3.1.2.1

## parsePromptValues

`prompt` の値を空白で分けて配列で返す。

空白が連続してできる空の要素は取り除く。
値の妥当性は検査しない。

## validatePromptValues

`prompt` の値が不正なら `invalid_request` を投げる。

`none`、`login`、`consent`、`select_account` 以外の値があるときに、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OIDC Core 1.0 §3.1.2.1

## validatePromptNoneNotCombined

`none` を併用していれば `invalid_request` を投げる。

`prompt` の値に `none` とほかの値が両方あるときに、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OIDC Core 1.0 §3.1.2.1

## validateMaxAge

`max_age` を検証し、秒数を返す。

値を `Number()` で数値に変換し、非負の整数でなければ、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

## validateDefaultMaxAge

登録された `default_max_age` を検証して返す。

`default_max_age` は秒数を表す非負の整数でなければならない（OIDC Dynamic Client Registration 1.0 §2）。
この値はリクエストではなくクライアントの登録メタデータから来るので、不正な値は設定ミス（サーバー側のエラー）として扱い、リダイレクトせずに `server_error` の `AuthorizationError` を投げる。

@spec OIDC Dynamic Client Registration 1.0 §2

## resolveMaxAge

適用する `max_age` を決めて返す。

リクエストに `max_age` があれば、検証してその値を返す（OIDC Core 1.0 §3.1.2.1）。
なければ、クライアントの登録の `default_max_age` を検証して返す（OIDC Dynamic Client Registration 1.0 §2）。
どちらもなければ `undefined` を返し、認証からの経過時間を制限しない。

@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Dynamic Client Registration 1.0 §2

## validateCodeChallenge

PKCE のパラメータを検証し、検証した値を返す。

`code_challenge` と `code_challenge_method` がともにあり、方式が `S256` で、`code_challenge` が 43 文字の base64url であることを確かめる。
どれかに反すると、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OAuth 2.1 §4.1.1
@spec OAuth 2.1 §7.5

## requireCodeChallenge

`code_challenge` があることを確かめて返す。

ないとき（空文字列を含む）は、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OAuth 2.1 §4.1.1

## requireCodeChallengeMethod

`code_challenge_method` があることを確かめて返す。

ないとき（空文字列を含む）は、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。
RFC 7636 §4.3 の既定値 `plain` で補わないので、省略は拒否する。

@spec RFC 7636 §4.3

## validateCodeChallengeMethod

`S256` 以外の方式なら `invalid_request` を投げる。

`code_challenge_method` が `S256` なら、その値を返す。
`plain` はセキュリティ上の理由で拒否する。
エラーはリダイレクトで返す。

@spec OAuth 2.1 §4.1.1
@spec OAuth 2.1 §7.5

## validateS256CodeChallenge

`code_challenge` の形式を検証する。

`S256` の `code_challenge` は 43 文字の base64url（パディングなし）でなければならず、長さか文字がこれに合わなければ、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。
トークンエンドポイントで `code_verifier` と比べるときまで待たずに、ここで形式の誤りを見つける。

@spec RFC 7636 §4.2

## validateAuthorizationCodePkce

認可リクエストの PKCE を検証し、検証した値を返す。

OAuth 2.1 では PKCE（`S256`）が必須なので、`code_challenge` と `code_challenge_method` を `validateCodeChallenge()` で検証する。
例外として、`options.allowNonPkceAuthorizationCodeFlow` が true で、コンフィデンシャルクライアントが PKCE のパラメータを両方とも省略したときだけ、省略を認めて空のオブジェクトを返す。
この例外は、OIDF の適合性テストのうち、静的に登録したクライアントで OP の基本機能を試すテストに合わせるためである。

@spec OAuth 2.1 §4.1.1
@spec OAuth 2.1 §7.5

## resolveClientForAuthorization

`client_id` の登録済みクライアントを取得して返す。

どの検証もリダイレクト先が決まる前に行うので、エラーはリダイレクトせずに `AuthorizationError` として投げる:
- `client_id` がない（空文字列を含む）ときは `invalid_request`。
- クライアントが登録されていないときは `invalid_request`。
- `ClientResolver` が別の `clientId` のクライアントを返したときは `server_error`。

[^10]: `ClientResolver` の実装が、問い合わせた `clientId` のクライアントを返したかを実行時に確かめる。別のクライアントのデータが混ざる不具合を見つけるためである。

## ResolveRequestObjectOptions.loadJwks

署名の検証に使う、クライアントが request_object の用途に登録した公開鍵を読む
（`parseRequestObject()` の `loadJwks`）。JOSE ヘッダーを検査した後でだけ呼び、
ヘッダーの `alg` と `kid` を渡す。`ClientKeyResolver.findClientKeys()` の第 3 引数
（`{ kid }`）に渡せば、`jwks_uri` を登録したクライアントの見慣れない kid で鍵を取り直せる
（OIDC Core 1.0 §10.1.1）。無いか、空の JWK Set を返すと、署名付き Request Object を
invalid_request_object で拒否する。
`request` がない場合と、許可された `alg: "none"` では鍵を使わないため省略できる。

## resolveRequestObjectParams

リクエストオブジェクトを検証し、パラメータを返す。

`request` パラメータがなければ、クエリパラメータのコピーをそのまま返し、`options.loadJwks` も呼ばない。
あれば、`request` パラメータで値として渡された署名付きのリクエストオブジェクト（JWS）を、クライアントが `request_object` の用途に登録した公開鍵で検証する（{@link parseRequestObject}）。
検証できたら、リクエストオブジェクトのクレームでクエリの値を上書きしたパラメータと、そのクレームを返す。
公開鍵は `options.loadJwks` で読む。呼ぶのはヘッダーの `alg` の確認を通った後だけで、ヘッダーの `alg` と `kid` を渡す。
受け付ける署名アルゴリズム（`options.supportedSigningAlgs`）の既定値は、core が検証できるすべての alg（{@link SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS}）である。
`options.requestObjectSigningAlg`（クライアントが登録した alg）があれば、ヘッダーの `alg` がそれと違うリクエストオブジェクトを拒否する（OIDC Core 1.0 §6.3.2）。
署名のない（`alg` が `none` の）リクエストオブジェクトは、`options.allowUnsigned` が true でなければ拒否する。

検証に失敗したリクエストオブジェクト（壊れた JWT、対応していない `alg`、登録した alg との不一致、鍵の不一致、署名の不一致、`jwks_uri` の取得の失敗）は信頼できないので、中の `redirect_uri` も信用しない。
そのため、リダイレクトせずに `invalid_request_object` の `AuthorizationError` を投げる（OIDC Core 1.0 §6.3）。

`response_type` と `client_id` は OAuth 2.0 のリクエスト構文の値を正とするので、上書きしない。
両者の一致は、あとの {@link validateRequestObjectConsistency} で検証する。

@spec OIDC Core 1.0 §6.1
@spec OIDC Core 1.0 §6.3 / §6.3.2

[^11]: 不正なリクエストオブジェクトは `invalid_request_object` で報告する（OIDC Core 1.0 §6.3）。リクエストオブジェクトを直すべきことを、`request` パラメータの使用をやめるべきことを示す `request_not_supported` と区別して伝えるためである。

## rejectUnsupportedRequestParams

未対応のパラメータがあれば例外を投げる。

次のパラメータがあると、それぞれのエラーコードの `AuthorizationError` を投げる:
- `request`: `options.requestParameterSupported` が false の構成でだけ `request_not_supported`（OIDC Core 1.0 §6.1、§6.3）。既定では対応しているものとして扱い、拒否しない。
- `request_uri`: ここに残っているのは取得していない `request_uri` なので `request_uri_not_supported`（OIDC Core 1.0 §6.2、§6.3）。取得する OP は先に `resolveRequestUriParams()` で `request` に置き換え、`request` との併用もそこで `invalid_request` にする（RFC 9101 §5）。
- `registration`: 対応していないので `registration_not_supported`（OIDC Core 1.0 §3.1.2.1、§7.2.1、§3.1.2.6）。

どれもリダイレクト先が決まったあとのエラーなので、リダイレクトで返す。

@spec OIDC Core 1.0 §6.1
@spec OIDC Core 1.0 §6.2
@spec OIDC Core 1.0 §6.3
@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Core 1.0 §7.2.1
@spec OIDC Core 1.0 §3.1.2.6

## validateRequestObjectConsistency

リクエストオブジェクトとクエリの整合性を検証する。

`response_type` と `client_id` は、OAuth 2.0 のリクエスト構文（クエリ）で送ることが必須（MUST）である（OIDC Core 1.0 §6.1）。
リクエストオブジェクトにもこれらが含まれていて、クエリの値と一致しない（クエリにないときを含む）ときは、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。
`response_type` は値の順序を問わずに比べる。
ほかのパラメータは、リクエストオブジェクトの値を優先する規則に従って、リクエストオブジェクト側の値を使う。
`requestObjectClaims` が `undefined`（`request` パラメータがない）なら何もしない。

@spec OIDC Core 1.0 §6.1

[^12]: 値の順序は問わないので、`token id_token` は `id_token token` と一致するとみなす（OAuth 2.0 Multiple Response Type Encoding Practices §1.2）。

## validateResponseType

`response_type` を検証し、正規化した値を返す。

次のときは、リダイレクトで返す `AuthorizationError` を投げる:
- `response_type` がないときは `invalid_request`（OAuth 2.1 §4.1.2.1）。
- `supportedResponseTypes` にない値は、OP 全体で対応していないので `unsupported_response_type`。
- クライアントが登録していない値は、そのクライアントに許されていないので `unauthorized_client`。登録がないクライアントの既定値は `["code"]` である（OIDC Dynamic Client Registration 1.0 §2、RFC 7591 §2）。

`supportedResponseTypes` の既定値は `["code"]`（認可コードフローだけ）である。
インプリシットフロー（OIDC Core 1.0 §3.2）にも応答する OP は `id_token` と `id_token token` を、ハイブリッドフロー（OIDC Core 1.0 §3.3）にも応答する OP は `code id_token`、`code token`、`code id_token token` を加えて渡す。

値の順序は問わず（OAuth 2.0 Multiple Response Type Encoding Practices §1.2）、{@link normalizeResponseType} の形で返す（`token id_token` は `id_token token` になる）。

`response_type` は OAuth 2.0 のリクエスト構文の値を正とするので、リクエストオブジェクトを適用する前のクエリパラメータ（`params`）を渡す（OIDC Core 1.0 §6.1）。

@spec OAuth 2.1 §4.1.2.1
@spec OIDC Core 1.0 §3.2
@spec OIDC Core 1.0 §3.3
@spec OAuth 2.0 Multiple Response Type Encoding Practices §1.2
@spec OIDC Core 1.0 §6.1
@spec OIDC Dynamic Client Registration 1.0 §2
@spec RFC 7591 §2

## validateAuthorizationScope

`scope` を検証し、重複を除いた配列を返す。

`scope` は、リクエストオブジェクトがあっても OAuth 2.0 のリクエスト構文（クエリ、`queryParams`）で送る必要がある（OIDC Core 1.0 §6.1）。
有効な値（`effectiveParams`。リクエストオブジェクトを使わないならクエリと同じものを渡す）を空白で分けて重複を除いて返す。

`options.requireOpenIdScope` が `true`（既定）なら、OpenID Connect のリクエストとして検証する。
クエリに `scope` がなければ `invalid_request` を、`openid` が含まれなければ `invalid_scope` を投げる（OIDC Core 1.0 §3.1.2.1）。

`false` なら、`openid` のないリクエストも OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。
この認可サーバーは既定のスコープを持たないので、クエリに `scope` がないときと、値が一つもないときは `invalid_scope` を投げる（RFC 6749 §3.3）。

どのエラーも、リダイレクトで返す `AuthorizationError` である。

@spec OIDC Core 1.0 §6.1
@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Core 1.0 §3.1.2.2
@spec RFC 6749 §3.3

[^13]: 空白区切りの `scope` を集合として扱い、最初に現れた順を保ったまま重複を取り除く（RFC 6749 §3.3）。トークンエンドポイント（`refresh_token` グラント）と同じ扱いであり、重複を取り除いても権限は変わらない。

## validateOpenIdScopeForResponseType

`code` 以外の `response_type` に `openid` がなければ `invalid_scope` を投げる。

`code` 以外の `response_type`（`id_token`、`id_token token`、`code id_token`、`code token`、`code id_token token`）は、OpenID Connect が定めるインプリシットフローとハイブリッドフローの値である（OIDC Core 1.0 §3.2.2.1、§3.3.2.1）。
どちらのフローのリクエストも `openid` を含まなければならないので、`openid` のないリクエストを OAuth 2.0 のリクエストとして受け付ける設定（{@link AuthorizationScopeOptions.requireOpenIdScope} が `false`）でも、これらの値には `openid` を求める。
`response_type` が `code` なら何もしない。
エラーは、リダイレクトで返す `AuthorizationError` である。

@spec OIDC Core 1.0 §3.2.2.1
@spec OIDC Core 1.0 §3.3.2.1

## applyOfflineAccessPolicy

`offline_access` を許可するか判定し、スコープを返す。

許可の条件を満たさない `offline_access` の要求は無視しなければならない（MUST）ので、スコープから取り除く（OIDC Core 1.0 §11）。
条件は `isOfflineAccessGranted` で判定する。
既定の {@link defaultIsOfflineAccessGranted} は、`prompt` に `consent` が含まれ、かつクライアントが `refresh_token` グラントを登録しているときに許可する。
`isOfflineAccessGranted` を差し替えれば、独自の許可の条件を使える。

ただし、`response_type` が認可コードを返さない場合（インプリシットフローの `id_token` と `id_token token`）は、`isOfflineAccessGranted` の結果によらず必ず取り除く。
OP は、認可コードが返る `response_type` をクライアントが使っていない限り、`offline_access` の要求を無視しなければならない（OIDC Core 1.0 §11）。

スコープに `offline_access` がなければ、何もせずにそのまま返す。
引数は書き換えない。

@spec OIDC Core 1.0 §11

[^14]: `response_type` が `code` を含まなければ、`offline_access` を必ず取り除く。インプリシットフローではリフレッシュトークンを返さないので（RFC 6749 §4.2.2）、どの許可の条件を満たしても `offline_access` は意味を持たない。

## validateDisplayParameter

`display` を検証して返す。

`display` は省略できる（OPTIONAL）が、指定するなら `page`、`popup`、`touch`、`wap` のどれかでなければならない（OIDC Core 1.0 §3.1.2.1）。
それ以外の値なら、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。
`display` がなければ `undefined` を返す。

@spec OIDC Core 1.0 §3.1.2.1

## validateAcrValuesParameter

`acr_values` を検証し、空白一つで区切り直して返す。

`acr_values` は省略できる（OPTIONAL）パラメータで、要求する `acr` の値を優先順に空白で区切って並べる（OIDC Core 1.0 §3.1.2.1）。
各値の構文は {@link validateAcrValues} が検査し、構文に合わなければ、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。
返す文字列でも、値の優先順は変えない。

OP がその認証コンテキストを満たせるかは検査しない。
満たした `acr` はトークンエンドポイントで決め、ID トークンとアクセストークンの `acr` クレームに入れる。

パラメータがないときと、値が一つもない（空文字列か空白だけの）ときは `undefined` を返す。
値のないパラメータは、省略されたものとして扱うためである（RFC 6749 §3.1）。

@spec OIDC Core 1.0 §3.1.2.1
@spec RFC 6749 §3.1

## validateAcrValues

`acr` の値の構文を検証する。

各値が、スコープの値と同じ構文（RFC 6749 §3.3 の `scope-token`）であることを確かめる。
空の値と、空白、制御文字、ASCII 以外の文字、二重引用符、バックスラッシュを含む値があれば、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec RFC 6749 §3.3

## parseAudienceParameter

`audience` を空白で分けて配列で返す。

`audience` がなければ `undefined` を返す。
空白が連続してできる空の要素は取り除くので、値が空白だけなら空の配列を返す。

## mergeRequestObjectParams

リクエストオブジェクトで上書きしたパラメータを返す。

クエリの値（`params`）を、リクエストオブジェクトのクレーム（`roClaims`）で上書きする（OIDC Core 1.0 §6.1）。
両方にあるパラメータには、リクエストオブジェクトの値を使う（OIDC Core 1.0 §6.3.3）。
上書きするのは `redirect_uri`、`scope`、`state`、`nonce`、`prompt`、`display`、`max_age`、`ui_locales`、`claims_locales`、`acr_values`、`login_hint`、`id_token_hint`、`audience`、`code_challenge`、`code_challenge_method`、`response_mode`、`claims` で、`response_type` と `client_id` は上書きしない。
クレームの値が文字列ならそのまま使い、数値と真偽値は文字列に直し、配列とオブジェクトは無視する。
`claims` だけは、配列でないオブジェクトなら JSON の文字列に直し、文字列ならそのまま使う（OIDC Core 1.0 §5.5）。
引数は書き換えず、新しいオブジェクトを返す。
署名は検証しないので、検証済みのクレームを渡す。

@spec OIDC Core 1.0 §6.1
@spec OIDC Core 1.0 §6.3.3
@spec OIDC Core 1.0 §5.5

[^15]: リクエストオブジェクトの値で上書きするパラメータ。`response_mode`（OIDC Core 1.0 §3.1.2.1）も上書きするので、レスポンスモードを決める機能（`form_post`、フラグメント、JARM）は、このパラメータを読むだけでリクエストオブジェクトの値を使える（同 §6.3.3）。`response_type` と `client_id` は OAuth 2.0 の構文の側（クエリ）を正とするので上書きせず、呼び出し側が `validateRequestObjectConsistency()` で一致だけを確かめる（同 §6.1）。`request` と `request_uri` はリクエストオブジェクトに含めてはならないので、含まれていても使わない（同 §6.1）。
[^16]: リクエストオブジェクトの中の `claims` は、JSON の文字列ではなく JSON のオブジェクトである（OIDC Core 1.0 §5.5）。`parseClaimsRequestParameter()` が扱えるように、JSON の文字列に直す。
[^17]: すべて文字列のクエリパラメータに、リクエストオブジェクトの値を重ねる。元の引数は書き換えない。

## parseClaimsRequestParameter

`claims` パラメータを解析し、クレームの要求を返す。

`claims` は JSON の文字列で渡される（OIDC Core 1.0 §5.5）。
採用するのは `userinfo` と `id_token` のメンバーだけで、各メンバーの中では、値が `null` かオブジェクト（`{ essential?, value?, values? }` の形を想定する）のクレーム要求だけを残し、オブジェクトの中身は検査しない。
`claims` がなければ `undefined` を返す。

次のときは、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる:
- 長さが `maxLength` を超える。
- JSON として解析できない。
- 解析した値が JSON のオブジェクトでない。

`maxLength` は `JSON.parse` の前に課す長さの上限で、認証されていない相手からのサービス妨害（DoS）を防ぐ。
既定値は {@link DEFAULT_MAX_CLAIMS_PARAMETER_LENGTH} である。

@spec OIDC Core 1.0 §5.5

[^18]: 信頼できない入力の長さの上限を、`JSON.parse` の前に確かめる。認可エンドポイントは認証なしで公開されており、巨大な `claims` や入れ子の深い `claims` を解析させると、CPU とメモリを枯渇させられる（アプリケーション層の DoS。OWASP API4:2023、RFC 9700 §2.5）。巨大な入力は、エラーの説明文に含めない（`sanitizeErrorDescription()` を通す扱いと揃える）。

## sanitizeClaimsMember

`null` かオブジェクトのクレーム要求だけを残して返す。

受け取るのは、`claims` パラメータの `userinfo` か `id_token` のメンバーである。
メンバーが JSON のオブジェクトでない（`null`、配列、文字列など）ときは `undefined` を返す。
値が文字列、数値、真偽値、配列のクレーム要求は黙って捨て、値がオブジェクトなら中身（`essential`、`value`、`values`）を検査せずに残す。
結果は新しいオブジェクトで返す。

@spec OIDC Core 1.0 §5.5.1

## validateSupportedResponseType

対応する `response_type` か検証し、正規化して返す。

OP が対応する値は `supportedResponseTypes`（既定値は `["code"]`）で渡す。
`response_type` がないときは `invalid_request` を、対応していない値なら `unsupported_response_type` を、リダイレクトで返す `AuthorizationError` として投げる（OAuth 2.1 §4.1.2.1）。
値の順序は問わず（OAuth 2.0 Multiple Response Type Encoding Practices §1.2）、{@link normalizeResponseType} の形で返す。
クライアントの登録との照合は {@link validateClientResponseType} が行う。

@spec OAuth 2.1 §4.1.2.1
@spec OAuth 2.0 Multiple Response Type Encoding Practices §1.2

## validateClientResponseType

クライアントの登録と `response_type` を照合する。

`response_type` がクライアントの登録（`responseTypes`）にないときは、リダイレクトで返す `unauthorized_client` の `AuthorizationError` を投げる。
登録がなければ `code` だけを許す（OIDC Dynamic Client Registration 1.0 §2）。
登録された値も順序を問わずに照合する（`token id_token` の登録は `id_token token` に一致する）。

@spec OIDC Dynamic Client Registration 1.0 §2

[^19]: `response_type` をクライアントごとに許可しているかを確かめる。クライアントがこの方法で認可コードを要求することを許されていないときは、`unauthorized_client` を返す（RFC 6749 §4.1.2.1、OAuth 2.1 §4.1.2.1）。OP 全体で対応していない場合の `unsupported_response_type` とは区別する。

## validateClientScope

未登録のスコープがあれば `invalid_scope` を投げる。

クライアントの登録メタデータの `scope` は、そのクライアントが要求してよいスコープの一覧である（RFC 7591 §2）。
一覧にないスコープを要求したときは、リダイレクトで返す `invalid_scope` の `AuthorizationError` を投げる（RFC 6749 §4.1.2.1）。
一覧を登録していない（`undefined`）クライアントは検証しない。

要求されたスコープは、`offline_access` の許可の条件（OIDC Core 1.0 §11）を適用する前の値で渡す。
登録外のスコープを要求したこと自体を誤りとして扱うので、あとで取り除かれる `offline_access` も照合する。

@spec RFC 7591 §2
@spec RFC 6749 §4.1.2.1
@spec OIDC Core 1.0 §11

## requireAuthorizationScope

クエリに `scope` があることを確かめて返す。

リクエストオブジェクトを使う場合も、`scope` はクエリに必要である（OIDC Core 1.0 §6.1）。
ないとき（空文字列を含む）は、リダイレクトで返す `invalid_request` の `AuthorizationError` を投げる。

@spec OIDC Core 1.0 §6.1

## requireExplicitAuthorizationScope

クエリに `scope` がなければ `invalid_scope` を投げる。

`openid` のないリクエストも受け付ける設定で、クエリの `scope` を確かめて返す。
クライアントが `scope` を省いたとき、認可サーバーは、あらかじめ決めた既定値で処理するか、不正なスコープとしてリクエストを失敗させなければならない（RFC 6749 §3.3）。
この認可サーバーは既定のスコープを持たないので、ないとき（空文字列を含む）は、リダイレクトで返す `invalid_scope` の `AuthorizationError` を投げる。

@spec RFC 6749 §3.3

## validateAuthorizationScopeNotEmpty

スコープの値が一つもなければ `invalid_scope` を投げる。

解析済みのスコープが空（`scope` が空白だけだった）なら、リダイレクトで返す `invalid_scope` の `AuthorizationError` を投げる。
`scope` は一つ以上の値を空白で区切った並びである（RFC 6749 §3.3）。

@spec RFC 6749 §3.3

## validateOpenIdScope

`openid` がなければ `invalid_scope` を投げる。

解析済みのスコープに `openid` が含まれることを確かめる。
エラーは、リダイレクトで返す `AuthorizationError` である。

@spec OIDC Core 1.0 §3.1.2.1

## filterOfflineAccessScope

不許可なら `offline_access` を除いて返す。

`granted` が true なら `scope` をそのまま返し、false なら `offline_access` を取り除いた新しい配列を返す（OIDC Core 1.0 §11）。
許可するかどうかの判定はせず、引数の配列も書き換えない。

@spec OIDC Core 1.0 §11

## appendAuthorizationResponse

登録済みのクエリの符号化を保ち、認可応答のパラメーターだけを追加または置換する。

@spec RFC 6749 §3.1.2
