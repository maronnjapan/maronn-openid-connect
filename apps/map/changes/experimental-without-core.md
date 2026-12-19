# experimental と google-login が core を使わないようにする

台帳の対応 `generate-core` の PR 2 である。
core を npm で配るのをやめる（PR 3）と、npm に残す experimental と google-login は、core を import できなくなる。
そこで、experimental の機能が使う core の関数と型を `packages/experimental/src/internal/` に写し、experimental の機能はその写しを呼ぶようにした。
google-login は、core の `generateRandomString()` の代わりに、google-login の中の関数で、Web Crypto の `crypto.getRandomValues()` を使って nonce を作る。

- 写した関数と型は、core のコードと JSDoc を変えずに写したので、OP の振る舞いは変わらない。
- 写したものは `package.json` の `exports` に載せないので、利用者は import できない。
- 写したファイルの先頭のコメントに、写し元を書いた。core の関数を直したときは、写しも同じように直すかを確かめる。
- 写した関数のテストも、core のテストから `src/internal/` に写した。
- experimental と google-login が core を import しないことは `.github/scripts/lint-core-imports.mjs` が、`package.json` に core を書かないことは `.github/scripts/verify-release-contract.mjs` が検査する。

## 気をつけること

experimental の機能が捕まえる `TokenError` と `IdTokenHintError` は、core のクラスではなく、写したクラスになった。
ID-JAG の発行では、リゾルバ（`refreshTokenResolver`、`authenticationSessionResolver`）が投げた core の `TokenError` も、これまで `invalid_request` に替えていた。
写したクラスの `instanceof` だけで判定すると、core の `TokenError` は替えずに投げ、生成コードがそれを `invalid_grant` などで返してしまう。
そこで、`name` が `'TokenError'` の例外も `TokenError` とみなし、これまでどおり `invalid_request` に替える（`isTokenError`）。

## verify, generateRandomString, arrayBufferToBase64Url, base64UrlToArrayBuffer, base64UrlToArrayBufferStrict, stringToArrayBuffer, rsaModulusBitLength, extractAlgorithmParamsFromJwk, resolveJwkSigningAlg, importJwkForJwsVerification, rsaSigningHashOf, ecSigningCurveOf, ecSigningAlgOfCurve

core の `crypto-utils.ts` から写した。
デバイス認可グラントと ID-JAG の発行が乱数の値を作るのに、ID-JAG の受け取りと WAG draft 02 がアサーションの署名を検証するのに使う。
ID-JAG の発行が ID トークンを検証するときも、写した `validateIdTokenHint()` を通って、これらを呼ぶ。

## rsaSigningHashOf, ecSigningCurveOf, ecSigningAlgOfCurve

core と同じく export しない関数で、`resolveJwkSigningAlg()` と `importJwkForJwsVerification()` だけが呼ぶ。

テストを変えない理由: core と同じく、この関数だけを確かめるテストは無い。呼び出し元（`resolveJwkSigningAlg()`、`importJwkForJwsVerification()`）のテストを core から写して足したので、RSA と EC の鍵の `alg` を決めるテストと、鍵を読み込むテストがこの関数を通る。挙げたエンドポイントのテストは、呼ぶ関数が写しに替わっても振る舞いが同じなので、同じ期待で通る。

## validateIdTokenHint, decodeIdTokenHint, validateIdTokenHintHeader, selectIdTokenHintKeys, verifyIdTokenHintSignature, validateIdTokenHintIssuer, validateIdTokenHintAudience, validateIdTokenHintExpiration, validateIdTokenHintIssuedAt, requireIdTokenHintSubject, assertNoExternalKeyHeaders

core の `id-token.ts` から写した。
ID-JAG の発行が、`subject_token` と `actor_token` に受け取った ID トークンを検証するのに使う（`resolveIdJagSubject()`、`resolveIdJagActor()`）。

## assertNoExternalKeyHeaders

core と同じく export しない関数で、`validateIdTokenHintHeader()` だけが呼ぶ。

テストを変えない理由: core と同じく、この関数だけを確かめるテストは無い。`validateIdTokenHintHeader()` と `validateIdTokenHint()` のテストを core から写して足したので、`jku`、`jwk`、`x5u`、`x5c` のヘッダーを拒否するテストがこの関数を通る。挙げたエンドポイントのテストは、呼ぶ関数が写しに替わっても振る舞いが同じなので、同じ期待で通る。

## resolveRefreshToken, validateRefreshTokenUnused, validateRefreshTokenClient, validateRefreshTokenExpiration, validateRefreshTokenSession, requireRefreshToken, requireStoredRefreshToken, validateRefreshTokenNotUsed, requireRefreshTokenSession, validateRefreshTokenSessionSubject

core の `refresh-token-grant.ts` から写した。
ID-JAG の発行が、`subject_token` に受け取ったリフレッシュトークンを、`refresh_token` グラントと同じ方法で検証するのに使う（`resolveIdJagSubjectFromRefreshToken()`）。

## isPublicTokenClient, selectRegisteredClientAuthMethods

core の `client-auth.ts` から写した。
ID-JAG の発行と受け取り、トークン交換が、public client かどうかを判定するのに使う。

## sanitizeErrorDescription

core の `error-utils.ts` から写した。
デバイス認可グラント、ID-JAG、WAG draft 02、トークン交換のエラーと、写した `TokenError` が、`error_description` に使えない文字を取り除くのに使う。

## resolveIdJagSubjectFromRefreshToken

検証の関数とリゾルバが投げた例外のうち、`TokenError` を `invalid_request` に替えるかどうかの判定を、`isTokenError()` に替えた。
写した `TokenError` のほかに、リゾルバが投げた core の `TokenError` も、これまでどおり `invalid_request` に替える（RFC 8693 §2.2.2）。
`TokenError` でない例外は、これまでどおりそのまま投げる。

## isTokenError

写した `TokenError` の例外と、`name` が `'TokenError'` の例外に true を返す関数を足した。
experimental は core を import しないので、生成コードのリゾルバが投げる core の `TokenError` を `instanceof` で判定できない。
core の `TokenError` は `name` に `'TokenError'` を入れるので、名前で判定する。
リゾルバが core の `TokenError` を投げたときに `invalid_request` で拒否することと、ほかの例外をそのまま投げることを、`issue-id-jag.test.ts` のテストに足した。

テストを変えない理由: この関数だけを確かめる `describe` は作らず、呼び出し元の `resolveIdJagSubjectFromRefreshToken` の `describe` に、この関数を通る 2 つのテストを足した。挙げたエンドポイントのテストは、生成コードのリゾルバが `TokenError` を投げないので、同じ期待で通る。

## generateNonce

google-login が core を使わないように、nonce の乱数を作る関数を足した。
core の `generateRandomString()` と同じく Web Crypto の `crypto.getRandomValues()` で乱数を作り、`btoa()` で base64url に符号化する。Node.js の API には頼らない。
32 バイトの乱数を base64url で符号化するので、core の `generateRandomString()` で作っていた nonce と同じ長さ（43 文字）と文字の種類になる。

## issueGoogleLoginNonce

nonce を、core の `generateRandomString()` ではなく `generateNonce()` で作る。
返す値の形と、nonce の記録をストアに保存する処理は変わらない。
乱数は、core で作っていたときと同じ Web Crypto の API で作るので、動く環境も変わらない。
