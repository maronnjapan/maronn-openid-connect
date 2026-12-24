## getClientKeyResolver

リクエストのクライアントの鍵を、登録された `jwks_uri` も使って読むリゾルバを返す。

配線をエンドポイントから呼ぶ関数に置き、依存には設定と素のリゾルバだけを持たせる。
機能の `context` フックが置き換えたリゾルバも、渡された依存にあるものを使う。

## withRegisteredClientJwksUri

`base`（db/ のリゾルバか、`applyOidc()` に渡したリゾルバ）を包み、`jwksUri` を持つクライアントには `config.clientJwksUriPurposes` の用途で `jwks_uri` の鍵だけを返すリゾルバを作って返す。

それらの用途では、`base` がそのクライアントに持つ鍵は読まない。
ほかのクライアントと用途には、`base` の鍵を返す。

クライアントは、鍵を求められたときに、渡された依存の `clientResolver` で探す。
機能が置いた `clientResolver`（動的クライアント登録は自分のクライアントを足す）も含まれる。
設定は、渡された依存の `config` から読む。

使えない `jwks_uri`（宛先の方針で拒否した、応答しない、JWK Set 以外を返した）は、ホストと理由を `console.warn` に書き、エラーをそのまま呼び出し側へ投げる。
リクエストオブジェクトは、理由を含まない固定の `error_description` で拒否される。

`options.fetch` は `globalThis.fetch` の代わりに使う fetch（`OidcProviderOptions.outboundFetch`）、`options.cache` はプロセスのキャッシュの代わりに使うキャッシュ（テスト用）である。

@spec RFC 7591 §2
@spec OIDC Core 1.0 §10.1.1

## clientJwksUriLoadOptionsOf

設定（`ProviderConfig`）の `jwks_uri` の項目から、core の `createClientJwksUriCache()` の `load()` に渡す設定を作って返す。

## hostOf

ログに書くための `jwks_uri` のホストを返し、URL として読めなければ `(an invalid URL)` を返す。

## assertClientJwksUriRegistration

登録するクライアントの `jwksUri` が `http` か `https` の絶対 URL でないとき、または `jwksUri` と `keys` を両方持つときに `Error` を投げ、それ以外は何もしない。

db/ の `registerClient()` が、何かを書き込む前に呼ぶ。
URL はフラグメントと userinfo を含んではならない。
OP がそのホストを取得してよいかは、鍵を取得するときに `allowInsecureClientJwksUri` で決める。
`jwksUri` を持つクライアントは `keys` を登録しない。RFC 7591 §2 が `jwks` と `jwks_uri` に求めるとおり、クライアントの鍵の出どころを 1 つにする。

@spec RFC 7591 §2
@throws {Error} `jwksUri` が正しくないとき、または `jwksUri` と `keys` を両方持つとき
