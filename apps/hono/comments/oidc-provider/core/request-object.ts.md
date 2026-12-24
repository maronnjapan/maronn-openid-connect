## ParseRequestObjectOptions.loadJwks

署名検証に使う、クライアントが登録した公開鍵（JWK Set）を読む。署名付き
（`alg !== "none"`）Request Object の検証に必須で、無ければ署名付き Request Object を拒否する。
許可された `alg: "none"` は鍵を使わないため、このオプションは省略できる。

## decodeJwtSegment

JWT のセグメントを復号し、JSON として解析して返す。

セグメントを base64url として復号し、UTF-8 の文字列として読んでから `JSON.parse()` に渡す。
解析した値の型は確かめないので、オブジェクト以外の JSON の値もそのまま返す。
標準の base64 の `+` と `/` や、パディングの `=` を含む値も復号する（base64url の厳密な検査はしない）。

@throws {DOMException} `InvalidCharacterError`: base64 として復号できないとき
@throws {SyntaxError} 復号した文字列を JSON として解析できないとき

## parseRequestObject

リクエストオブジェクトを検証し、ペイロードを返す。

`request` は JWS のコンパクト形式（`.` で区切った三つのセグメント）でなければならない。
返すペイロードは、認可リクエストのパラメータを持つ JSON オブジェクトである。

鍵を読む前に、ヘッダーの `alg` を次の順で確かめる。
`requiredSigningAlg` があれば、それと一致しない `alg` を `none` も含めて最初に拒否する（OIDC Core 1.0 §6.3.2）。
続いて、`none` を `allowUnsigned` が `true` のときだけ受け付け、`supportedSigningAlgs` にない `alg` を拒否する（RFC 8725 §3.2）。
鍵は、これらの確認を通った後でだけ、`loadJwks` にヘッダーの `alg` と（あれば）`kid` を渡して読む。
そのため、受け付けないリクエストオブジェクトが `jwks_uri` への通信を起こすことはない。

署名の検証には、ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ読んだすべての鍵を候補にする。
候補のうち、`use` がないか `sig` で、使える `alg`（{@link resolveJwkSigningAlg}）がヘッダーの `alg` と同じ鍵だけを順に試す（RFC 8725 §3.1）。
鍵はヘッダーの `alg` のとおりにインポートし（{@link importJwkForJwsVerification}）、2048 ビット未満の RSA 鍵（RFC 7518 §3.3）やインポートできない鍵は飛ばす。
どれか一つの鍵で署名を検証できれば、ペイロードを返す。

次のときは `RequestObjectError` を投げる:
- `request` が文字列でないか空のとき、または `.` で区切ったセグメントが三つでないとき（五つのセグメントからなる JWE も拒否する）。
- ヘッダーかペイロードを JSON オブジェクトとして復号できないとき、またはヘッダーに `alg` がないとき。
- `requiredSigningAlg` があり、ヘッダーの `alg` と一致しないとき。
- `alg` が `none` で、`allowUnsigned` が `false` のとき、または署名のセグメントが空でないとき。
- `alg` が `supportedSigningAlgs` にないとき、または `loadJwks` がないか、空の JWK Set を返したとき。
- `loadJwks` が `jwks_uri` の取得の失敗（`ClientJwksUriError`）を投げたとき。理由を含まない固定の文言にする。
- ヘッダーの `kid` と一致する鍵がないとき、ヘッダーの `alg` で使える鍵がないとき、またはどの鍵でも署名を検証できないとき。

`loadJwks` が `ClientJwksUriError` 以外のエラーを投げたときは、そのまま投げる。

@spec OIDC Core 1.0 §6.1 / §6.3.2
@spec RFC 8725 §3.1 / §3.2
@spec RFC 7518 §3.3
@throws {RequestObjectError} 形式が不正なとき、`alg` が登録した alg や受け付ける alg と合わないとき、鍵を読めないか見つからないとき、署名を検証できないとき

[^1]: リクエストオブジェクトは JWT であり、そのうち三つのセグメントからなる JWS のコンパクト形式だけを受け付ける（OIDC Core 1.0 §6.1）。五つのセグメントからなる JWE など、ほかの形は拒否する。
[^2]: request_object_signing_alg を登録したクライアントのリクエストオブジェクトは、すべてその alg で署名されていなければならない（OIDC Core 1.0 §6.3.2 / OIDC Dynamic Client Registration 1.0 §2）。そのため、`none` を見るより先に確かめる。
[^3]: `none` のアルゴリズムでは署名のセグメントが空になるので、空でなければ拒否する（RFC 7519 §6）。
[^4]: ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ読んだすべての鍵を候補にする。
[^5]: ヘッダーの `alg` は鍵を使うアルゴリズムと一致しなければならず、鍵は使える alg を一つに決めて使う（RFC 8725 §3.1、resolveJwkSigningAlg）。`use` が `sig` 以外の鍵は、署名の検証に使わない（RFC 7517 §4.2）。
[^6]: 2048 ビット未満の RSA 鍵（RFC 7518 §3.3）や、WebCrypto がインポートできない鍵は飛ばす。

## loadVerificationKeys

`loadJwks` にヘッダーの `alg` と（あれば）`kid` を渡して、署名の検証に使う鍵を読んで返す。

`jwks_uri` の取得の失敗（`ClientJwksUriError`）は、理由を含まない固定の文言の `RequestObjectError` に変えて投げる。
失敗の理由は OP の内側のネットワークを探る手がかりになるので、応答に出さない。
ほかのエラーはそのまま投げる。

@throws {RequestObjectError} `loadJwks` が `ClientJwksUriError` を投げたとき

[^7]: クラスではなく形で見分ける。プロセスで共有するキャッシュは、別に読み込まれた core の複製が作ったものかもしれない（isClientJwksUriError）。
