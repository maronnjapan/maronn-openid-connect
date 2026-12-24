## decideRefreshTokenIssuance

リフレッシュトークンを発行するかと、その種類を返す。

種類は、ログインセッションに結び付けるもの（オンライン）と、ログインセッションが終わっても使えるもの（`offline_access`）の二つである。
クライアントが `grant_types` に `refresh_token` を登録しているときに限り、次のどちらかが成り立てば発行する。
- グラントが `offline_access` を持つ。
- 設定の `onlineRefreshTokenEnabled` が true で、結び付けるセッションがある。

ただし、設定の `refreshTokenRotationEnabled` が false なら、`refresh_token` グラントでは発行せず、クライアントは提示したリフレッシュトークンを使い続ける。

@spec OIDC Core 1.0 §11
@spec RFC 9700 §4.14
@spec RFC 6749 §6

[^1]: クライアントが `grant_types` に `refresh_token` を登録しているかを確かめ、登録していなければリフレッシュトークンを発行しない。`grant_types` の既定値は `["authorization_code"]` である（RFC 7591 §2、OIDC Dynamic Client Registration 1.0 §2）。登録していないクライアントにリフレッシュトークンを渡しても、`grant_type=refresh_token` で使った時点で `validateClientGrantType()` が `unauthorized_client` で拒否する。一度も使えない長期の認証情報をクライアントに保存させるだけになるので、発行しない（RFC 9700 §4.14）。
[^2]: グラントが `offline_access` を持つかを決める（RFC 6749 §6、OIDC Core 1.0 §11）。リフレッシュでスコープを狭めたときは、このリクエストで発行するアクセストークンと ID トークンの権限を狭めるだけにし、リフレッシュトークンのローテーションを続けるかどうかとは切り離す。ローテーションを続けるかは、元のグラントが `offline_access` を持っていたかで決める。 - `authorization_code` グラント: 今回許可したスコープに `offline_access` があるか。 - `refresh_token` グラント: 元のリフレッシュトークンのグラントが `offline_access` を持っていたか（`validatedRequest.hadOfflineAccess`）。狭めたスコープから `offline_access` を外しても、元のグラントの権限は失われないので、ローテーションを続ける。
[^3]: オンラインのリフレッシュトークンを結び付けるセッションを決め、`offline_access` を持つグラントでは結び付けない。OIDC Core 1.0 §11 は、`offline_access` を「エンドユーザーがログインしていないときにも使えるリフレッシュトークン」と定義したうえで、リフレッシュトークンの用途がそれに限られないことも明示している（「認可サーバーは、ほかの状況でもリフレッシュトークンを発行してよい（MAY）」）。この OP は、その「ほかの状況」をオンラインのリフレッシュトークンとして実装し、ログインセッションに結び付ける。 - `authorization_code` グラント: 認可コードが持つ `sessionId`（ログインしたときに作ったもの）。 - `refresh_token` グラント: 元のリフレッシュトークンの結び付きをそのまま引き継ぎ、ローテーションで外れないようにする。
[^4]: ローテーションしない設定（`refreshTokenRotationEnabled` が false）なら、`refresh_token` グラントでは新しいリフレッシュトークンを発行しない。新しいものが発行されなければ、クライアントは提示したリフレッシュトークンを使い続ける（RFC 6749 §6）。提示されたものを使用済みにしないことは、`revoke-rotated-refresh-token` ステップが同じ設定を読んで決める。
[^5]: 結び付けるセッションが分からなければ、オンラインのリフレッシュトークンは発行しない。ブラウザのセッションを持たないグラント（デバイス認可グラント）がこれに当たる。ログアウトしても使えなくならないリフレッシュトークンを渡さないよう、分からないときは発行しない側に倒す。
