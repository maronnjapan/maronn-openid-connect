---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

core 0.14.0（mTLS のクライアント認証の結果を受け取る `ClientAuthContext.mutualTls`、`readJwkCertificateChain()` など）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.14.0 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を core と同時に公開する。

experimental は、core 0.14.0 の API を使う次の変更を含む。

- PAR エンドポイントの `handlePushedAuthorizationRequest()` と `resolveParClient()` のコンテキストに `mutualTls` を加え、core の `extractClientCredentials()` に渡す。
- 動的クライアント登録は、`jwks` の鍵の `x5c`（RFC 7517 §4.7）が読める形なら、その `x5c` を鍵に残して登録し、201 のレスポンスにも返す。これまでは `x5c` を必ず落としていた。読めない形の `x5c` は、これまでどおり鍵から落とす。
