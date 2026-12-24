## isNonEmptyString

値が空でない文字列なら `true` を返す。

型ガードなので、`true` を返したあとは `value` を `string` として扱える。
長さだけを見るので、空白だけの文字列にも `true` を返す。

## normalizeList

文字列か文字列の配列を、新しい配列にして返す。

文字列は要素が 1 つの配列にし、配列は複製する。
要素の重複は取り除かない。
投げる `TypeError` のメッセージは `label` で始まる。

@throws {TypeError} `value` が空文字か空の配列のとき、または空文字や文字列でない要素を含むとき

## toGoogleLoginError

検証のエラーを `GoogleLoginError` に変換して返す。

Google の公開鍵を取得できなかったことを示すエラーは `signing_key_unavailable`（503）にする。
gaxios の HTTP エラーと、メッセージが `Failed to retrieve verification certificates` で始まるエラー（ライブラリが公開鍵の取得の失敗に付ける文言）がこれに当たる。
鍵を取得できないのは一時的な障害であり、トークンが不正だったわけではないので、`invalid_id_token` と分ける。

それ以外のエラーは、トークンを受け入れなかったものとして `invalid_id_token`（401）にする。
どちらの場合も、元のエラーを `cause` に入れ、そのメッセージをそのまま使う。

## createGoogleIdTokenVerifier

ID トークンを検証する `GoogleIdTokenVerifier` を作る。

返すオブジェクトの `verify()` は、google-auth-library の `OAuth2Client.verifyIdToken` で ID トークンを検証し、ペイロードを返す。
手順は Google のドキュメントの Node.js のサンプルと同じで、`new OAuth2Client()`、`client.verifyIdToken({ idToken, audience })`、`ticket.getPayload()` の順に呼ぶ。
`options.client` を渡せばその `OAuth2Client` を使い、渡さなければ `options.clientOptions` で新しく作る。

`verify()` は次のときに投げる。
- `clientId` が空のとき: `TypeError`
- ID トークンが空文字のとき: `invalid_id_token`（ライブラリは呼ばない）
- ライブラリが検証に失敗したとき: {@link GoogleLoginError} に変換したエラー（`invalid_id_token` か `signing_key_unavailable`）
- ペイロードがないとき: `invalid_id_token`

## getDefaultGoogleIdTokenVerifier

プロセスで共有する ID トークンの検証器を返す。

初めて呼ばれたときに {@link createGoogleIdTokenVerifier} で既定のオプションのまま作り、以後は同じ {@link GoogleIdTokenVerifier} を返す。
Google の公開鍵のキャッシュは `OAuth2Client` のインスタンスにあり、`Cache-Control` の期間は公開鍵を取得し直さない。
検証のたびに作り直すと、そのたびに公開鍵を取得することになる。

## validateGoogleHostedDomain

`hd` が許可したドメインのどれかであることを検証する。

ログインを組織のアカウントに限るときに使う、任意の検証である。
`hd` は、アカウントを管理する組織のドメインを示すクレームで、個人の Google アカウントには付かない。
Google のドキュメントによれば、組織のユーザーだけを受け入れる場合は `hd` を確かめる必要がある。

`hostedDomain` を渡さなければ何も確かめない。
渡した場合は、`hd` のないトークン（個人の Google アカウント）も拒否する。

@throws {GoogleLoginError} `invalid_hosted_domain`: `hd` がないか、`hostedDomain` のどれとも一致しないとき
@throws {TypeError} `hostedDomain` が空文字か空の配列のとき、または空文字を含むとき

## validateGoogleEmailVerified

`email_verified` が `true` であることを検証する。

任意の検証だが、メールアドレスで OP のユーザーと対応付ける構成では必須になる。
確かめないと、メールアドレスを検証していない Google アカウントが、同じメールアドレスを使う他人の OP のアカウントに結び付いてしまうためである。

値が `true` そのもののときだけ通し、文字列の `"true"` やクレームがない場合は拒否する。

@throws {GoogleLoginError} `email_not_verified`: `email_verified` が `true` でないとき

## validateGoogleIdTokenNonce

`nonce` クレームが期待値と一致することを検証する。

`nonce` をストア（{@link consumeGoogleLoginNonce}）ではなく Cookie やセッションに保持する構成で使う、任意の検証である。
`expectedNonce` を渡さなければ何も確かめない。
渡した場合は、`nonce` のないトークンも拒否する。

@throws {GoogleLoginError} `invalid_nonce`: `nonce` がないか、`expectedNonce` と一致しないとき

## verifyGoogleIdToken

Google の ID トークンを検証し、ペイロードを返す。

まず検証器（`options.verifier`）で ID トークンを検証する。
既定の検証器（{@link getDefaultGoogleIdTokenVerifier}）は、google-auth-library で署名、`iss`、`aud`、有効期限を検証する。
続けて、オプションで求めた項目だけを、`hd`（`hostedDomain`）、`email_verified`（`requireVerifiedEmail`）、`nonce`（`expectedNonce`）の順に確かめる。

生成されたコードは、この関数を使わずに、検証器と個々の検証の関数を順に呼んでもよい。

@throws {GoogleLoginError} `invalid_id_token` か `signing_key_unavailable`: 検証器が ID トークンを受け入れなかったとき
@throws {GoogleLoginError} `invalid_hosted_domain`、`email_not_verified`、`invalid_nonce`: オプションで求めた確認に通らなかったとき
