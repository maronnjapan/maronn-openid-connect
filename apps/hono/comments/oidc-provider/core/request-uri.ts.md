## isRequestUriError

値が {@link RequestUriError} なら true を返す。

クラスではなく `name` で見分けるので、別に読み込まれた core の複製が投げたエラーも見分けられる。

## validateRequestUri

`uri` が OP の取得してよい `request_uri` なら `uri` をそのまま返し、そうでなければ `RequestUriError` を投げる。

長さが `policy.maxLength`（既定 512 文字）以内で、フラグメントを除いた URL が `validateClientJwksUri()` と同じ宛先の検査を通るものだけを通す。
つまり、空白と制御文字を含まない絶対 URL で、スキームが `https`（`policy.allowInsecure` のときは `http` も）で、userinfo を含まず、ホストが `localhost` やループバック・私設・リンクローカルの IP リテラルでない（`policy.allowInsecure` のときは通す）ものである。
フラグメントは含んでよい（OIDC Dynamic Client Registration 1.0 §2。取得のときに除く）。
取得先を SSRF の踏み台にしないための検査である。

@spec OIDC Core 1.0 §6.2
@spec RFC 9101 §5.2
@spec RFC 9101 §10.4.1
@throws {RequestUriError} 長すぎるとき、または宛先の検査を通らないとき

## requestUriFetchUrl

`request_uri` からフラグメント（`#` から後ろ）を除いた、取得する URL を返す。

フラグメントはクライアントが中身の識別（中身の SHA-256 ハッシュなど）に使うもので、取得の要求には含めない（RFC 3986 §3.5）。

@spec OIDC Core 1.0 §6.2
@spec RFC 3986 §3.5

## matchesRegisteredRequestUri

`uri` がクライアントの登録した `request_uris` のどれかと完全に一致すれば true を返す。

フラグメントも含めて文字列として比べる（`require_request_uri_registration`、OIDC Discovery 1.0 §3）。

@spec OIDC Discovery 1.0 §3
@spec OIDC Dynamic Client Registration 1.0 §2

## FetchRequestObjectOptions.fetch

取得に使う fetch。既定は `globalThis.fetch`。egress プロキシ経由の fetch やテストのスタブを渡す

## fetchRequestObjectByReference

`request_uri` の Request Object を 1 回取得し、前後の空白を除いた本文（JWT のコンパクト形式の文字列）を返す。

宛先を {@link validateRequestUri} で検査してから、フラグメントを除いた URL を `GET` で、`Accept: application/jwt`、`redirect: 'manual'`、`signal: AbortSignal.timeout(timeoutMs)` を付けて取得する。
リダイレクトには従わない。リダイレクト先は宛先の検査を通っていないからである。
応答の `Content-Type` は見ない。
本文が Request Object として正しいか（署名、alg）は、受け取った側が `resolveRequestObjectParams()` で確かめる。

200 以外（3xx を含む）の応答、`Content-Length` が上限を超える応答、読み進めて上限を超えた本文、UTF-8 でない本文、空の本文は、どれも `RequestUriError` にする。

@spec OIDC Core 1.0 §6.2
@spec RFC 9101 §5.2.3
@spec RFC 9101 §10.4.1 / §10.4.2
@throws {RequestUriError} 宛先の検査、取得、応答の検査のどれかに失敗したとき

[^1]: `redirect: 'error'` は、すべての実行環境の fetch が受け付けるわけではない（Cloudflare Workers）。そのため `manual` にし、リダイレクトは 3xx（か opaqueredirect）の応答として下で拒否する。

## ResolveRequestUriOptions.load

`request_uri` の Request Object を取得する。既定では使わず、呼び出し側が
fetchRequestObjectByReference に設定を添えて渡す。`RequestUriError` を投げると、
理由を応答に出さない固定の文言の `invalid_request_uri` になる。

## resolveRequestUriParams

`request_uri` の Request Object を取得し、`request_uri` を `request` に置き換えたパラメータを返す。

`request_uri` がなければ、パラメータの複製をそのまま返し、`options.load` も呼ばない。
あれば、`request` との併用を拒否し、`options.registeredRequestUris` があれば登録との一致を確かめてから、`options.load` で取得する。
返すパラメータは、`request_uri` を除き、取得した JWT を `request` に入れたもので、そのまま `resolveRequestObjectParams()` に渡す。
署名、alg、署名なしの許可の規則は、値で渡した Request Object と同じになる（OIDC Core 1.0 §6.2）。

どのエラーも、Request Object を検証する前の、`redirect_uri` を信用できない段階のものなので、リダイレクトしない `AuthorizationError` として投げる（OIDC Core 1.0 §3.1.2.6）。

@spec OIDC Core 1.0 §6.2
@spec OIDC Core 1.0 §6.3
@spec RFC 9101 §5.2
@throws {AuthorizationError} `invalid_request`: `request` と `request_uri` を両方含むとき
@throws {AuthorizationError} `invalid_request_uri`: 登録されていない `request_uri` のとき、または取得できないとき（`options.load` が `RequestUriError` を投げたとき）

[^2]: `request` と `request_uri` は一緒に使ってはならない（OIDC Core 1.0 §6.2、RFC 9101 §5）。
[^3]: 失敗の理由は OP の内側のネットワークを探る手がかりになるので、応答に出さない。

## errorNameOf

投げられた値の名前（`TimeoutError`、`TypeError` など）を返し、名前がなければ `Error` を返す。

エラーのメッセージに失敗の種類だけを載せ、元のメッセージは載せないために使う。

## discardBody

読まない応答の本文を取り消し、取り消しに失敗しても何もしない。

## readBodyWithin

応答の本文を UTF-8 の文字列として読んで返し、`maxBytes` を超えた時点で読むのをやめて `RequestUriError` を投げる。

本文がなければ空文字を返す。
読んでいるあいだに失敗したとき（タイムアウトのシグナルによる中断を含む）と、UTF-8 として読めないときも `RequestUriError` を投げる。

@throws {RequestUriError} 本文が `maxBytes` を超えたとき、読めなかったとき、UTF-8 でないとき

[^4]: タイムアウトのシグナルは、読んでいる途中の本文も中断する。
