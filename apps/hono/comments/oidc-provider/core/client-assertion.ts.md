## ClientAssertionJtiStore.consume

`key` を `expiresAt`（Unix epoch 秒）まで覚え、初めての `key` なら `true`、覚えている `key` なら `false` を返す。

## invalidClientAssertion

クライアントアサーションの検査の失敗を表す `invalid_client` の `TokenError` を返す。

どの検査の失敗も、クライアント認証の失敗としてクライアントに `invalid_client` で伝える（RFC 7521 §4.2.1）。

@spec RFC 7521 §4.2.1

## decodeJsonObjectSegment

JWT のセグメントを base64url として復号し、JSON のオブジェクトとして返す。

復号できないとき、JSON として読めないとき、JSON のオブジェクト（配列と `null` を除く）でないときは `undefined` を返す。

## decodeClientAssertion

クライアントアサーションを JWS のコンパクト形式として分解し、ヘッダー、クレーム、署名の対象と署名を返す。

`.` で区切った三つのセグメントからなり、ヘッダーとペイロードが JSON のオブジェクトで、ヘッダーに文字列の `alg` があるものだけを受け付ける。
五つのセグメントからなる JWE や、署名のセグメントが空のもの（`alg: none` の JWT）は拒否する。
ヘッダーの `crit`（RFC 7515 §4.1.11）は、この OP が理解する拡張が無いので、あれば拒否する。
`kid` は文字列のときだけ返す。
署名は検証しないので、返したクレームは {@link verifyClientAssertionSignature} が通るまで信用しない。

@spec RFC 7523 §3
@spec RFC 7515 §7.1
@spec RFC 7515 §4.1.11
@throws {TokenError} `invalid_client`: 形式が正しくないとき

## validateClientAssertionAlg

クライアントアサーションのヘッダーの `alg` が受け付けるアルゴリズムであることを確かめる。

`none` と HS 系（対称鍵の署名）は、どの設定でも拒否する。
private_key_jwt はクライアントの秘密鍵による署名であり（OIDC Core 1.0 §9）、署名の無い JWT は認証にならないためである。
`registeredAlg`（クライアントが登録した `token_endpoint_auth_signing_alg`）があれば、その alg だけを受け付ける（OIDC Dynamic Client Registration 1.0 §2 の MUST）。
そのうえで、`supportedAlgs`（OP が `token_endpoint_auth_signing_alg_values_supported` で公開する alg）にない alg を拒否する（RFC 8725 §3.1）。

@spec OIDC Core 1.0 §9
@spec OIDC Dynamic Client Registration 1.0 §2
@spec RFC 8725 §3.1
@throws {TokenError} `invalid_client`: `alg` を受け付けないとき

## validateClientAssertionSubject

クライアントアサーションの `iss` と `sub` が、どちらもクライアントの `client_id` であることを確かめる。

@spec OIDC Core 1.0 §9
@spec RFC 7523 §3
@throws {TokenError} `invalid_client`: `iss` か `sub` が `clientId` でないとき

## validateClientAssertionAudience

クライアントアサーションの `aud` が、`audiences` の値を一つ以上含むことを確かめる。

`aud` は文字列か文字列の配列で、どちらでもない値や空の配列は拒否する（RFC 7519 §4.1.3）。
`audiences` には呼ばれたエンドポイントの URL と OP の issuer を渡す。
OIDC Core 1.0 §9 は Token Endpoint の URL を `aud` に求め、RFC 7523 §3 は認可サーバーを示す値として issuer も認める。

@spec OIDC Core 1.0 §9
@spec RFC 7523 §3
@spec RFC 7519 §4.1.3
@throws {TokenError} `invalid_client`: `aud` が `audiences` のどれも含まないとき

## validateClientAssertionTimes

クライアントアサーションの `exp`、`iat`、`nbf` を確かめ、`exp` を返す。

`exp` は必須で、数値で、`now - leewaySeconds` より後でなければならない（期限切れの拒否。RFC 7523 §3）。
`iat` と `nbf` は任意で、あれば数値で、`now + leewaySeconds` を超えてはならない（未来に発行されたものと、まだ使えないものの拒否）。

@spec RFC 7523 §3
@spec RFC 7519 §4.1.4 / §4.1.5 / §4.1.6
@throws {TokenError} `invalid_client`: `exp` がないか期限切れのとき、`iat` か `nbf` が数値でないか未来のとき

## requireClientAssertionJti

クライアントアサーションの `jti` を返す。

`jti` は再利用を見分けるための識別子で、private_key_jwt では必須である（OIDC Core 1.0 §9）。

@spec OIDC Core 1.0 §9
@spec RFC 7519 §4.1.7
@throws {TokenError} `invalid_client`: `jti` が空でない文字列でないとき

## validateClientAssertionClaims

クライアントアサーションのクレームを確かめ、`jti` と、`jti` を覚えておく期限を返す。

{@link validateClientAssertionSubject}、{@link validateClientAssertionAudience}、{@link validateClientAssertionTimes}、{@link requireClientAssertionJti} をこの順に呼ぶ。
署名は確かめないので、{@link verifyClientAssertionSignature} と組み合わせて使う。

@spec OIDC Core 1.0 §9
@spec RFC 7523 §3
@throws {TokenError} `invalid_client`: どれかのクレームが正しくないとき

## loadClientAssertionKeys

クライアントが `private_key_jwt` の用途に登録した公開鍵を読んで返す。

`kid` があれば `ClientKeyResolver.findClientKeys()` の手がかりに渡すので、`jwks_uri` を登録したクライアントが鍵を足したときは、見慣れない `kid` で `jwks_uri` を取り直す（OIDC Core 1.0 §10.1.1）。
`jwks_uri` の取得の失敗（`ClientJwksUriError`）は、理由を含まない固定の文言の `invalid_client` にする。
失敗の理由は OP の内側のネットワークを探る手がかりになるので、応答に出さない。
ほかのエラーはそのまま投げる。

@spec OIDC Core 1.0 §9
@spec OIDC Core 1.0 §10.1.1
@throws {TokenError} `invalid_client`: `jwks_uri` から鍵を取得できないとき

[^1]: クラスではなく形で見分ける。プロセスで共有するキャッシュは、別に読み込まれた core の複製が作ったものかもしれない（isClientJwksUriError）。

## verifyClientAssertionSignature

クライアントアサーションの署名を、クライアントの公開鍵のどれかで検証する。

ヘッダーに `kid` があれば `kid` が一致する鍵を、なければすべての鍵を候補にする。
候補のうち、`use` がないか `sig` で、使える alg（`resolveJwkSigningAlg()`）がヘッダーの `alg` と同じ鍵だけを順に試す（RFC 8725 §3.1）。
鍵はヘッダーの `alg` のとおりにインポートし（`importJwkForJwsVerification()`）、2048 ビット未満の RSA の鍵やインポートできない鍵は飛ばす。
どれか一つの鍵で署名を検証できれば返る。

@spec OIDC Core 1.0 §9
@spec RFC 7515 §5.2
@spec RFC 8725 §3.1
@throws {TokenError} `invalid_client`: 鍵がないとき、`kid` か `alg` に合う鍵がないとき、どの鍵でも署名を検証できないとき

[^2]: 2048 ビット未満の RSA の鍵（RFC 7518 §3.3）や、WebCrypto がインポートできない鍵は飛ばす。

## consumeClientAssertionJti

クライアントアサーションの `jti` を消費し、使用済みなら拒否する。

`jti` はクライアントごとに一意であればよいので（RFC 7519 §4.1.7）、`client_id` と `jti` の組をキーにして `store` に `replayWindowEndsAt` まで覚えさせる。
キーは `[clientId, jti]` の JSON なので、どちらの値に区切りの文字が含まれていても、別の組のキーと同じにならない。
署名とクレームを確かめた後で呼ぶ。検証できないアサーションの `jti` を覚えると、正しいクライアントの `jti` を先に使わせる妨害ができるためである。

@spec RFC 7523 §3
@spec OIDC Core 1.0 §9
@throws {TokenError} `invalid_client`: 同じ `jti` のアサーションがすでに使われたとき
