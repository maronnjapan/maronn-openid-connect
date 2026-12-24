## OidcProviderOptions.outboundFetch

The fetch the OP sends its requests to URLs a client registered or sent
with: the jwks_uri of the clients (RFC 7591 §2, client-jwks-uri.ts), and
the request_uri of an authorization request (OIDC Core 1.0 §6.2, the
request-object feature). Defaults to globalThis.fetch. Pass a fetch that
goes through an egress proxy to keep the fetches away from the networks
of the OP: the destination checks see the host of a URL, not the
addresses its name resolves to.

## OidcProviderOptions.storage

Stores to use instead of db/: the stores on the database createDatabase() (db/) returns for each request.

## OidcProviderOptions.acrResolver

acr / amr of the tokens (OIDC Core 1.0 §2 / §3.1.2.1 / RFC 9068 §2.2.1):
return the acr / amr your login satisfied for the acr values the client
requested. The ID Token carries both and the access token the acr.
Omit it to put the most preferred requested acr value (acr_values) into
both tokens, without amr (the resolve-acr-amr step of endpoints/token/).

## OidcProviderOptions.jwksProvider

JWKS provider used to verify id_token_hint (OIDC Core 1.0 §3.1.2.2).
Omit to use the OP's own ID Token signing keys by default, so an ID Token
the OP issued can be presented back as id_token_hint without extra wiring.
Override only when hints are signed by a different key set.

## validateSigningKeySet

署名鍵の集合を検証し、使えない集合なら例外を投げる。

次のどれかに当てはまると `Error` を投げる。
- 鍵が一つもない。
- 強度の足りない鍵がある（鍵長が 2048 ビット未満の RSA の鍵、楕円曲線が P-256、P-384、P-521 のどれでもない EC の鍵、RSA と EC 以外の鍵）。
- 鍵が二つ以上あるのに、`kid` が空の鍵か、`kid` が重複する鍵がある（RFC 7517 §4.5）。
- `requireRs256` が `true` なのに、RS256 の鍵がない（OIDC Core 1.0 §15.1）。

@spec OIDC Core 1.0 §10.1

[^1]: 鍵が一つもなければ投げる。新しいトークンには集合の最初の鍵で署名するので、鍵が少なくとも一つ要る。

## Provider.handle

Answers a request whose path is the one of the route.

## createProvider

オプションから OP を組み立てて返す。

返す値はフレームワークを知らない。
これを呼ぶのは、フレームワーク専用のファイル（`hono.ts` など）だけである。
そのファイルは、`routes` のパスをすべての HTTP メソッドで登録し、届いたリクエストを `ProviderRequest` にして `handle()` に渡し、返った `ProviderResponse` を送る。

`routes` には、すべての OP にあるエンドポイント（`/authorize`、`/token` など）のあとに、`features/enabled.ts` の機能が加えるエンドポイントを並べる。
`handle()` は、CORS、HTTP メソッドの検査、依存の組み立て、エンドポイントの処理を順に行う（`serveRoute()`）。

[^2]: 既定のビューを、オプションで渡された画面（ログイン、同意、エラー、機能の画面）で上書きする。

## loadSigningKeys

用途ごとの署名鍵の集合を読み込み、検証して返す。

返すのは、汎用（`signingKeys`）、ID トークン用（`idTokenSigningKeys`）、UserInfo 用（`userinfoSigningKeys`）の三つの集合である。
用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。
プロバイダが投げたとき、または読み込んだ集合が `validateSigningKeySet()` の検証に通らないときは、その `Error` がそのまま伝わる。

@spec OIDC Core 1.0 §10.1

[^3]: 各プロバイダは、登録した鍵の集合を返す。新しいトークンには集合の最初の鍵で署名し、すべての鍵を JWKS エンドポイントで公開するので、ローテーションで外した鍵や別のアルゴリズムの鍵の署名も検証できる。
[^4]: 用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。

## createProviderDependencies

OP の依存を一つのオブジェクトに組み立てて返す。

入れるのは、設定、用途ごとの署名鍵の集合、ストア、ストアの上に作ったリゾルバ、クライアントのリゾルバ、各機能の `context` フックが返す値などである。
オプションでリゾルバが渡されていれば、既定のものの代わりにそれを使う。
クライアントの鍵のリゾルバはそのまま入れ、`jwks_uri` の扱いはエンドポイントが呼ぶ `getClientKeyResolver()` に置く。
既定の認証と ID トークンの検証鍵も、使う側で型のあるストアと署名鍵から読む。

実行環境の値が要るもの（署名鍵、ストア、`db/` のクライアント）は `runtime` で受け取るので、この関数はリクエストを読まない。
ビューは画面の部品なので、ここには入れない。

[^5]: 各機能が自分のステップのために加える値を、`features/enabled.ts` の順に重ねる。

## createProviderEdge

縁に置く値（`edge.ts` の `ProviderEdge`）を、オプションから組み立てて返す。

`customSessionRequestInputOf` は、オプションで渡されていればそれを使う。
渡されていなければ、空のオブジェクトを返す関数を使う。
アプリが `SessionRequestInput` に値を足していないあいだは、取り出す値がないためである。

## emptySessionRequestInput

アプリが `SessionRequestInput` に足した値がないときの、空の値を返す。

型の上では、足した値があるときは `customSessionRequestInputOf` が必須になる（`edge.ts` の `SessionRequestInputOption`）ので、この関数は足した値がないときにだけ使われる。

## dependenciesFor

一つのリクエストの OP の依存を組み立てて返し、署名鍵を使えなければ `undefined` を返す。

ストアとクライアントのリゾルバは、オプションで渡されていればそれを、なければリクエストのデータベース（`db/`）のものを使い、`createProviderDependencies()` に渡す。

署名鍵を読み込めないとき、または読み込んだ集合が `validateSigningKeySet()` の検証に通らないときは `undefined` を返す。
鍵を使わないエンドポイントも、そのときは処理を始めない。
それ以外の失敗（データベースの接続や、機能の `context` フックが投げたときなど）は、そのまま伝わる。

## resolveProviderStores

リクエストで使うストアを返す。

`storage` オプションがストアそのものならそれを返し、関数ならリクエストを渡して呼んだ結果を返す。
オプションがなければ、`createDatabase()` でリクエストのデータベースを作り、その上に `db/` のストアを作って返す。
