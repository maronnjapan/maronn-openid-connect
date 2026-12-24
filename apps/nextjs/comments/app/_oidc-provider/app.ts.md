## OidcProviderOptions.outboundFetch

The fetch the OP sends its requests to URLs a client registered or sent
with: the jwks_uri of the clients (RFC 7591 §2, client-jwks-uri.ts), and
the request_uri of an authorization request (OIDC Core 1.0 §6.2, the
request-object feature). Defaults to globalThis.fetch. Pass a fetch that
goes through an egress proxy to keep the fetches away from the networks
of the OP: the destination checks see the host of a URL, not the
addresses its name resolves to.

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

## loadSigningKeys

用途ごとの署名鍵の集合を読み込み、検証して返す。

返すのは、汎用（`signingKeys`）、ID トークン用（`idTokenSigningKeys`）、UserInfo 用（`userinfoSigningKeys`）の三つの集合である。
用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。
プロバイダが投げたとき、または読み込んだ集合が `validateSigningKeySet()` の検証に通らないときは、その `Error` がそのまま伝わる。

@spec OIDC Core 1.0 §10.1

[^2]: 各プロバイダは、登録した鍵の集合を返す。新しいトークンには集合の最初の鍵で署名し、すべての鍵を JWKS エンドポイントで公開するので、ローテーションで外した鍵や別のアルゴリズムの鍵の署名も検証できる。
[^3]: 用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。

## createProviderDependencies

OP の依存を一つのオブジェクトに組み立てて返す。

入れるのは、設定、用途ごとの署名鍵の集合、ストア、ストアの上に作ったリゾルバ、クライアントのリゾルバ、各機能の `context` フックが返す値などである。
オプションでリゾルバが渡されていれば、既定のものの代わりにそれを使う。
クライアントの鍵のリゾルバはそのまま入れ、`jwks_uri` の扱いはエンドポイントが呼ぶ `getClientKeyResolver()` に置く。
既定の認証と ID トークンの検証鍵も、使う側で型のあるストアと署名鍵から読む。

実行環境の値が要るもの（署名鍵、ストア、`db/` のクライアント）は `runtime` で受け取るので、この関数はリクエストも `provider.ts` も読まない。

[^4]: 各機能が自分のステップのために加える値を、`features/enabled.ts` の順に重ねる。
