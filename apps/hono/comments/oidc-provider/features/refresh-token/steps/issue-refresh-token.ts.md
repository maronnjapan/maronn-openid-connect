## issueRefreshToken

リフレッシュトークンを発行し、保存して返す。

発行しないと決めたときは、何もせずに `undefined` を返す。
発行するときは、ランダムな文字列のリフレッシュトークンを作り、ローテーションに使うレコードをストアに保存する。
`authTime` が `undefined` なら、`TokenError`（`invalid_grant`）を投げる。
有効期限は、最初に発行した時刻に設定の `refreshTokenAbsoluteLifetime` を足した時刻で、ローテーションしても延びない。

`grantId`、`audience`、`authTime`、`acr`、`amr`、`azp` は、ローテーションしても同じ値を引き継ぐ。
引き継ぐので、認可コードが再利用されたときに後から発行したトークンもまとめて失効させられ、`aud` が広がることもなく、リフレッシュで発行し直す ID トークンは最初の認証のときの値を保つ（OIDC Core 1.0 §12.1）。
`nonce` は最初の発行のときだけ保存し、ローテーションでは引き継がない（リフレッシュでは `undefined` になる）。
機能（dpop、mtls）がパブリッククライアントのリフレッシュトークンも鍵か証明書に束縛するとき（束縛が `refreshTokenCnf` を持つとき）は、リフレッシュトークンのレコードにその確認 `cnf` を保存する。

@spec OAuth 2.1 §4.3.1
@spec OAuth 2.1 §6.1
@spec OIDC Core 1.0 §12.1
@spec RFC 9449 §5
@spec RFC 8705 §4

[^1]: `authTime` がなければ、リフレッシュトークンを発行せずに `invalid_grant` で拒否する。ここでは `authTime` が決まっているはずである（`authorization_code` グラントでは認可コードの `authTime`、`refresh_token` グラントでは `validatedRequest.authTime`）。
[^2]: リフレッシュトークンの有効期限は、最初に発行した時刻から数えた絶対的な期間だけで決める（OAuth 2.1 §6.1）。ローテーションしても最初の発行時刻（`originalIssuedAt`）を引き継ぎ、`expiresAt` をそこから数えた期限に固定する。使うたびに期限を延ばす方式はとらないので、リフレッシュを繰り返しても有効期限は先に延びず、漏れたリフレッシュトークンが長く使われることを防ぐ。 - `authorization_code` グラント: 今回が最初の発行なので、`originalIssuedAt` は `issuedAt` と同じ。 - `refresh_token` グラント: 元のリフレッシュトークンの `originalIssuedAt` をそのまま引き継ぐ。
[^3]: 保存するリフレッシュトークンのスコープには、グラントが `offline_access` を持つ限り `offline_access` を残す（RFC 6749 §6）。狭めたスコープ（`validatedRequest.scope`）から `offline_access` が外れても、次のローテーションを続けられるようにするためである。アクセストークンには `validatedRequest.scope` をそのまま使うので、このリクエストで発行するトークンの権限は狭めたままになる。
