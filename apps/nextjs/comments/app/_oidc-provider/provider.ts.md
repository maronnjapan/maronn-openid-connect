## secondsFromEnvironment

環境変数 `variable` の値（0 を含む 0 以上の整数）を、設定の `field` の秒数にしたオブジェクトを返し、整数でなければ `Error` を投げる。

環境変数がないか空のときは空のオブジェクトを返すので、config.ts の既定値がそのまま残る。

@throws {Error} 値が 0 以上の整数として読めないとき

## dependencies

このリクエストの OP の依存を組み立てて返し、署名鍵を使えなければ `undefined` を返す。

用途ごとの署名鍵の集合を `loadSigningKeys()`（`app.ts`）で読み込み、`createProviderDependencies()` に、`options`、ストア、`db/` のクライアントと一緒に渡す。
クライアントとその鍵は、`options` にリゾルバがあればそれを、なければ `db/` のものを使う。
`handle.ts` が、リクエストごとにこれを一度だけ呼び、返ったオブジェクトをエンドポイントに渡す。

署名鍵を読み込めないとき、または読み込んだ集合が署名に使えないとき（空の集合、強度の足りない鍵、区別できない `kid`、RS256 の鍵がない ID トークンの集合）は `undefined` を返す。
鍵を使わないエンドポイントも、そのときは処理を始めない。
ルートハンドラは 503 で応答し（`serveRoute()`）、ページはエラー画面を描画する（`renderPage()`）。
それ以外の失敗（機能の `context` フックが投げたときなど）は、そのまま伝わる。

@spec OIDC Core 1.0 §10.1

## customSessionRequestInputOf

`Cookie` ヘッダーのほかにアプリが `SessionRequestInput`（session.ts）へ足した値を、リクエストから取り出して返す。

足した値が無いので、空のオブジェクトを返す。
`declare module` で `SessionRequestInput` に項目を足すと、この `return` が型検査で落ちる。
そのときは、足した項目をここでリクエストから取り出して返す。
値を取り出して返すだけにし、検証や、ストアの参照は書かない（それはリゾルバがする）。同期の関数にする。
`Cookie` ヘッダーの値は、この関数によらず、必ずリゾルバへ渡る。

## acrResolver

要求された acr_values の最優先の値と pwd の amr を返し、要求がなければ undefined を返す。

acr / amr of the tokens (OIDC Core 1.0 §2 / §3.1.2.1): the ID Token carries
both, and the access token the acr (RFC 9068 §2.2.1).

As generated, it echoes the most-preferred requested acr_values entry back,
which is what the OIDF oidcc-ensure-request-with-acr-values-succeeds module
checks.
Without acr_values (or claims.id_token.acr.values) the tokens carry no acr.
A real deployment must map this to its actual authentication context instead
of trusting the request.

## createEphemeralRs256KeyProvider

一つの RS256 の鍵を返し続けるプロバイダを作る。

作るときに RS256 の鍵を一つ生成し、`getSigningKeys()` のたびに、その鍵だけを含む配列を返す。
鍵はどこにも保存しないので、プロセスが終わると失われる。

## generateSigningKey

2048 ビットの RS256 の鍵ペアを生成して返す。

返す `SigningKey` には、秘密鍵と、公開鍵の JWK を入れる。
JWK の `alg` は `RS256`、`use` は `sig`、`kid` は環境変数 `OIDC_SIGNING_KEY_ID` の値（既定は `nextjs-rs256-key`）である。
