## buildDpopConfirmation

DPoP の鍵の JWK Thumbprint から、トークンの `cnf` の値を返す。

@spec RFC 9449 §6.1
@spec RFC 7800 §3.1

## readDpopJkt

レコードの `cnf` から、DPoP の鍵の JWK Thumbprint を返す。

トークンや認可コードのレコード、JWT のクレームのどれにも使える。
`cnf` がないか、`cnf.jkt` が文字列でなければ `undefined` を返す（DPoP の鍵に束縛されていない）。

@spec RFC 9449 §6.1
@spec RFC 9449 §6.2

## parseDpopJkt

認可リクエストの `dpop_jkt` を確かめ、JWK Thumbprint として返す。

パラメータがないときと、値が空のときは `undefined` を返す（値のないパラメータは、省略したものとして扱う。RFC 6749 §3.1）。
`dpop_jkt` は、DPoP の鍵の JWK Thumbprint で、SHA-256 の 32 バイトをパディングのない正規の base64url にした 43 文字でなければならない。
正規でない base64url の値（末尾の文字の余りのビットが 0 でない値）は、トークンリクエストの DPoP proof の鍵から計算する JWK Thumbprint と一致することがないので、これも拒否する。

@spec RFC 9449 §10
@spec RFC 7638 §3
@spec RFC 6749 §3.1
@throws {DpopError} `invalid_request`: 値が JWK Thumbprint の形でないとき

## resolvePushedDpopJkt

PAR のリクエストの DPoP proof の鍵の JWK Thumbprint を、プッシュされた認可リクエストの認可コードを束縛する鍵として返す。

PAR のリクエストの DPoP proof の鍵は、`dpop_jkt` で送った鍵として扱う（RFC 9449 §10.1）。
プッシュされた認可リクエストにも `dpop_jkt` があるときは、DPoP proof の鍵と同じでなければ拒否する（RFC 9449 §10.1 の MUST）。

@spec RFC 9449 §10.1
@throws {DpopError} `invalid_dpop_proof`: `dpop_jkt` と DPoP proof の鍵の JWK Thumbprint が違うとき

## dpopBoundAccessTokensOf

クライアントが `dpop_bound_access_tokens`（常に DPoP を使う）を登録しているかを返す。

クライアントの `dpopBoundAccessTokens`（`config.ts` が `RegisteredClient` に足すメンバー）が `true` なら `true` を返す。
動的クライアント登録のクライアントは、登録したメタデータを `registrationMetadata` に `dpop_bound_access_tokens` の名前で持つので、その値が `true` のときも `true` を返す。
どちらでもなければ `false` を返す（省略したときの既定値は `false`）。
真偽値の `true` だけを数え、文字列の `"true"` のような値は数えない。

@spec RFC 9449 §5.2

## requireDpopProofForClient

`dpop_bound_access_tokens` を登録したクライアントのトークンリクエストに、DPoP proof があることを確かめる。

`dpopBoundAccessTokens` が `true`（クライアントが常に DPoP を使うと登録した）なのに、`DPoP` ヘッダーが無い（`proof` が `undefined`）リクエストを拒否する（MUST）。
`dpopBoundAccessTokens` が `false` なら、DPoP proof が無くても何もしない。

@spec RFC 9449 §5.2
@throws {DpopError} `invalid_dpop_proof`: `dpop_bound_access_tokens` を登録したクライアントのリクエストに DPoP proof が無いとき

## validateDpopBoundGrant

認可コードかリフレッシュトークンを束縛した鍵と、トークンリクエストの DPoP proof の鍵が同じであることを確かめる。

束縛していない（`boundJkt` が `undefined`）なら何もしない。
束縛しているなら、DPoP proof がない、または DPoP proof の鍵の JWK Thumbprint が違うリクエストを拒否する。

@spec RFC 9449 §5
@spec RFC 9449 §10
@throws {DpopError} `invalid_grant`: DPoP proof がないとき、別の鍵の DPoP proof のとき

## selectDpopRefreshTokenJkt

発行するリフレッシュトークンを束縛する鍵の JWK Thumbprint を返す。

パブリッククライアントが DPoP proof を送ったときは、リフレッシュトークンをその鍵に束縛する（MUST）。
コンフィデンシャルクライアントのリフレッシュトークンは、クライアント認証で送り手が限られているので束縛しない（`undefined` を返す）。

@spec RFC 9449 §5
