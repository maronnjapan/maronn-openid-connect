---
'@maronn-openid-connect/core': minor
---

クライアント証明書によるクライアント認証（mTLS、RFC 8705 §2）の結果を、クライアント認証の関数が受け取れるようにした。
証明書の読み取りと、登録した証明書との照合は core では行わない。
呼び出す側が照合を済ませ、その結果だけを core に渡す。

**加えたもの**

- 型 `MutualTlsClientAuthMethod`（`'tls_client_auth' | 'self_signed_tls_client_auth'`）と `MutualTlsClientAuthentication`（`{ clientId, method }`）。
- `isMutualTlsClientAuthMethod(method)` と `selectMutualTlsClientAuthMethod(clientId, mutualTls)`。
- `readJwkCertificateChain(value)`。JWK の `x5c`（RFC 7517 §4.7）として読める値（空でない base64 の文字列の、空でない配列）ならその配列を、そうでなければ `undefined` を返す。
- `Jwk` に `x5c?: string[]`。
- `ClientKeyPurpose` に `'self_signed_tls_client_auth'`、`ClientKeysByPurpose` に同じ名前のメンバー。

**変えたもの**

- `ClientAuthMethod` に `'tls_client_auth'` と `'self_signed_tls_client_auth'` を加えた。`ClientAuthMethod` のすべての値を `switch` などで場合分けしている型検査は、この 2 つの分岐が要る。
- `ClientAuthContext` に `mutualTls?: MutualTlsClientAuthentication` を加えた。`extractClientCredentials()` は、リクエストがほかの認証情報を提示しておらず、`mutualTls.clientId` がリクエストの `client_id` と同じときに、`method` を `mutualTls.method` にして返す。`mutualTls` を渡さない呼び出しの結果は変わらない。
- `validateClientAuthMethod()` は、提示された方式が mTLS の方式のとき、クライアントがその方式を登録しているかどうかだけを確かめる（シークレットは求めない）。
- `parseClientJwkSet()` は、鍵の `x5c` が `readJwkCertificateChain()` で読める形なら、その `x5c` を鍵に残す。これまでは `x5c` を必ず落としていた。読めない形の `x5c` は、これまでどおり鍵から落とし、鍵は残す。
