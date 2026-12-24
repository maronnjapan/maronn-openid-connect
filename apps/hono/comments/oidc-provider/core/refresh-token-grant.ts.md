## resolveRefreshToken

提示されたリフレッシュトークンの保存済みの情報を返す。

返す値は、`refresh_token` パラメータのトークンの文字列と、リゾルバの `resolve()` が返した保存済みの情報の組である。
使用済みかどうか、有効期限、発行先のクライアントは、ここでは確かめない。

@throws {TokenError} `invalid_request`: `refresh_token` パラメータがないか空のとき、またはリゾルバが渡されていないとき
@throws {TokenError} `invalid_grant`: ストアにトークンが見つからないとき

## validateRefreshTokenUnused

使用済みなら、同じグラントを失効させて拒否する。

使用済み（`used` が `true`）のトークンは、ローテーションで後継のトークンに置き換えられた古いトークンである。
古いトークンが再び提示されたときは、トークンが漏洩した可能性がある。
そこで、リゾルバに `revokeTokensByGrantId` があれば、グラント ID が同じアクセストークンとリフレッシュトークンをすべて失効させてから、`TokenError`（`invalid_grant`）を投げる（OAuth 2.1 §4.3.1、RFC 9700 §4.14）。
`revokeTokensByGrantId` がなければ、失効させずに投げる。
未使用のトークンには何もしない。

@spec OAuth 2.1 §4.3.1
@spec RFC 9700 §4.14
@throws {TokenError} `invalid_grant`: トークンが使用済みのとき

## validateRefreshTokenClient

別のクライアントに発行されたトークンなら拒否する。

トークンの `clientId` が、認証したクライアントの ID（`authenticatedClientId`）と一致しなければ、`TokenError`（`invalid_grant`）を投げる。

@throws {TokenError} `invalid_grant`: トークンが別のクライアントに発行されていたとき

## validateRefreshTokenExpiration

有効期限を過ぎたリフレッシュトークンを拒否する。

`expiresAt` が `currentTime`（既定値は現在のエポック秒）以下なら、`TokenError`（`invalid_grant`）を投げる。
有効期限と同じ時刻をすでに期限切れとみなすのは、JWT の `exp` と同じ扱いである（RFC 7519 §4.1.4）。
ここで確かめる `expiresAt` は、最初の発行から数える有効期限であり、ローテーションしても延びない。

@throws {TokenError} `invalid_grant`: 有効期限を過ぎているとき

## validateRefreshTokenIdleTimeout

使われない期間が上限を超えたトークンを拒否する。

上限（`idleTimeoutSeconds`）は、トークンが最後に使われてから（`lastUsedAt` から）次に使われるまでに空いてよい秒数で、有効期限とは別に設ける任意の制限である。
`currentTime - lastUsedAt` が `idleTimeoutSeconds` を超えたら、`TokenError`（`invalid_grant`）を投げる。
経過した秒数がちょうど `idleTimeoutSeconds` のときは拒否しない。
`idleTimeoutSeconds` が `undefined` か 0 以下のとき、またはトークンに `lastUsedAt` が保存されていないときは、何も確かめない。

@throws {TokenError} `invalid_grant`: 最後に使われてから `idleTimeoutSeconds` 秒を超えて経過しているとき

## validateRefreshTokenSession

結び付いたセッションが終了していれば拒否する。

`sessionId` を持つリフレッシュトークン（以下、オンラインのリフレッシュトークン）は、OP の認証セッションに結び付いている。
`sessionId` を持たないリフレッシュトークン（オフラインのリフレッシュトークン）はセッションから独立しているので、何も確かめない。
オンラインのリフレッシュトークンには、次のときに `TokenError`（`invalid_grant`）を投げる:
- `sessionResolver` が渡されていない。
- `sessionResolver.findSession()` がセッションを返さない（セッションがないか、終了している）。
- セッションのサブジェクトが、トークンのサブジェクトと異なる。

OIDC Core 1.0 §11 は、`offline_access` を、エンドユーザーがログインしていないときにも使えるリフレッシュトークンを求めるスコープとして定義している。
同じ節は、リフレッシュトークンの用途は `offline_access` に限られず、認可サーバーはほかの場面でもリフレッシュトークンを発行してもよい（MAY）とも書いている。
この実装は、そのほかの場面で発行するリフレッシュトークンをオンラインのリフレッシュトークンとし、`sessionId` で認証セッションに結び付ける。

リゾルバがないときに通さず拒否するのは、確かめられないトークンを通すと、ログアウトした後も使えるリフレッシュトークンが残るためである。

@spec OIDC Core 1.0 §11
@throws {TokenError} `invalid_grant`: リゾルバがないとき、セッションが見つからないとき、セッションのサブジェクトが異なるとき

## validateRefreshTokenScope

発行するトークンのスコープを検証して返す。

`requestedScope`（リクエストの `scope` パラメータ）がなければ、元のグラントのスコープ（`originalScope`）をそのまま返す。
あれば半角空白で分けて重複を取り除き、すべての値が元のグラントのスコープに含まれることを確かめてから返す（RFC 6749 §6）。
値が一つもないとき（空文字列や空白だけのとき）と、元のグラントにない値を含むときは、`TokenError`（`invalid_scope`）を投げる。

@spec RFC 6749 §6
@throws {TokenError} `invalid_scope`: 要求されたスコープが空のとき、または元のグラントにない値を含むとき

## buildValidatedRefreshTokenRequest

検証済みのリフレッシュトークンのリクエストを返す。

それまでのステップの結果から、`grantType` が `refresh_token` のリクエストを組み立てる。
クライアント ID には認証したクライアントの ID を、スコープには `effectiveScope`（{@link validateRefreshTokenScope} が返した値）を入れる。
サブジェクト、グラント ID、オーディエンス、認証時刻、`nonce`、`acr`、`amr`、`azp`、最初の発行時刻、セッションの ID は、保存済みのトークンの値をそのまま引き継ぐ。
`hadOfflineAccess` は、元のトークンのスコープ（縮小する前のスコープ）に `offline_access` があれば `true` にする。

## requireRefreshToken

`refresh_token` パラメータの値を確かめて返す。

トークンリクエストの `refresh_token` パラメータがないか空文字列なら、`TokenError`（`invalid_request`）を投げる。
ストアからトークンを読む前に呼ぶ。

@throws {TokenError} `invalid_request`: `refresh_token` パラメータがないか空のとき

## requireStoredRefreshToken

見つかったトークンの情報を返し、なければ拒否する。

ストアから読んだリフレッシュトークンの情報を受け取り、`null` か `undefined`（見つからなかった）なら `TokenError`（`invalid_grant`）を投げる。
それ以外は、受け取った値をそのまま返す。

@throws {TokenError} `invalid_grant`: トークンが見つからなかったとき

## validateRefreshTokenNotUsed

使用済みのリフレッシュトークンなら拒否する。

`used` が `true`（ローテーション済み）なら、`TokenError`（`invalid_grant`）を投げる。
再利用されたときに同じグラントのトークンをすべて失効させる処理（RFC 9700 §4.14）は、呼び出し側が先に済ませておく。

@throws {TokenError} `invalid_grant`: `used` が `true` のとき

## requireRefreshTokenSession

見つかったセッションを返し、なければ拒否する。

`sessionId` を持つ（オンラインの）リフレッシュトークンが結び付いた認証セッションを、呼び出し側がストアから読んで渡す。
渡された値が `null` か `undefined`（セッションがないか、終了している）なら、`TokenError`（`invalid_grant`）を投げる。
それ以外は、受け取ったセッションをそのまま返す。

@throws {TokenError} `invalid_grant`: セッションが見つからなかったとき

## validateRefreshTokenSessionSubject

セッションのサブジェクトがトークンと違えば拒否する。

`sessionSubject`（認証セッションのサブジェクト）と `refreshTokenSubject`（リフレッシュトークンのサブジェクト）が異なれば、`TokenError`（`invalid_grant`）を投げる。

@throws {TokenError} `invalid_grant`: サブジェクトが異なるとき

## validateRefreshTokenScopeNotEmpty

要求されたスコープが空なら拒否する。

`requestedScopes`（リフレッシュトークンのリクエストで指定されたスコープ）に値が一つもなければ、`TokenError`（`invalid_scope`）を投げる。

@throws {TokenError} `invalid_scope`: `requestedScopes` が空の配列のとき

## validateRefreshTokenScopeWithinGrant

元のグラントにないスコープが要求されたら拒否する。

`requestedScopes` のうち `originalScope` に含まれない値があれば、それらの値をエラーの説明に並べて `TokenError`（`invalid_scope`）を投げる。
リフレッシュトークンで要求できるスコープは、元のグラントのスコープの範囲内に限られる（RFC 6749 §6）。

@spec RFC 6749 §6
@throws {TokenError} `invalid_scope`: 元のグラントにない値を含むとき
