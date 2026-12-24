## issueIdToken

`openid` スコープがあれば ID トークンを発行して返す。

スコープに `openid` がなければ、ID トークンを発行せずに `undefined` を返す。
`at_hash` には同じレスポンスで返すアクセストークンのハッシュの左半分を入れ、ID トークンをそのアクセストークンに結び付ける（OIDC Core 1.0 §3.1.3.6）。
`acr` と `amr` には `resolveTokenAcrAmr()` が決めた値を入れ、リフレッシュでは最初の認証のときの値を引き継ぐ（OIDC Core 1.0 §12.1）。
機能のどれかがブラウザのセッションをクライアントに示すとき（`idTokenSidOf()`）は、認可コードかオンラインのリフレッシュトークンが持つセッション ID から計算した `sid` を入れる。
`offline_access` のリフレッシュトークンはセッション ID を持たないので、その ID トークンには `sid` を入れない。

@spec OIDC Core 1.0 §3.1.3.6
@spec OIDC Core 1.0 §12.1
@spec OIDC Front-Channel Logout 1.0 §3
@spec OIDC Back-Channel Logout 1.0 §2.1

[^1]: ID トークンは、スコープに `openid` があるときだけ発行する。`refresh_token` グラントでも ID トークンを返してよく（MAY）、返すときは最初の認証と同じ `auth_time`、`acr`、`amr` で発行し直す（OIDC Core 1.0 §12、§12.1）。リフレッシュでは `nonce` が `undefined` になる。OIDC Core 1.0 §12.2 が、発行し直す ID トークンに残すクレームに `nonce` を挙げていないためである。
[^2]: このアクセストークンのハッシュの左半分から `at_hash` を求め、ID トークンをアクセストークンに結び付ける（OIDC Core 1.0 §3.1.3.6）。ハッシュ関数は、ID トークンの署名鍵の `alg` に合わせる。
[^3]: ログアウトの機能のどれかが有効なら、ブラウザのセッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。セッション ID を持つのは、認可コードと、オンラインのリフレッシュトークンである。`offline_access` のリフレッシュトークンはセッションに結び付かず、セッション ID を持たないので、`sid` を入れない。`sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
[^4]: ID トークンに独自のクレームを加えるときは、署名する前のここでペイロードに加える（例: `idTokenPayload.tenant_id = await lookupTenant(subject);`）。
