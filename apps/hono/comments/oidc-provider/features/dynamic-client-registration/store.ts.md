## toClientRegistration

登録したクライアントから保存用のレコードを作る。

レコードには、OP が読むフィールド（db/ の `registerClient()` が受け取るもの。`jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`requestUris`、画面に表示する `clientName` などのメタデータも含む）、`jwks` の公開鍵を `jwksPurposes` のすべての用途に割り当てたもの（`keys`）、プロジェクト独自のコードが読むための登録したメタデータ（`RegisteredClient.registrationMetadata`）を入れる。
`client_secret` は平文では入れず、`clientSecretHash` に渡されたハッシュだけを入れる。

登録時には、認証方式と署名アルゴリズムを文字列の型で表す。
パッケージの側には、この OP の認証方式とアルゴリズムの一覧がないためである。
登録エンドポイントがそれらを登録の設定とこの OP の署名鍵に照らして検証済みなので、ここでは検証し直さずに `RegisteredClient` の型に絞り込む。

## keysByPurpose

用途ごとに `jwks` の鍵の複製を割り当てて返す。

用途ごとに別の JWK Set を作り、どの JWK Set にも `jwks` のすべての鍵の複製を入れる。

## withDynamicallyRegisteredClients

`base` になければ動的登録から探すリゾルバを作る。

作るリゾルバの `findClient()` は、まず `base` に問い合わせ、見つかればそのクライアントを返す。
見つからなければ動的登録のストアを探し、登録があれば鍵（`keys`）を除いたクライアントを、なければ `null` を返す。
先に `base` に問い合わせるので、静的に登録したクライアントが動的登録に隠されることはない。
そのうえ、`/register` が発行する ID には `dcr-` の接頭辞が付き、人が名付ける静的なクライアントの ID と区別できるようにしてある。

作るリゾルバは `base` と同じ型である。
`ClientResolver` と `TokenClientResolver` を兼ねる値はどちらとしても使い続けられ、ストアから返す `RegisteredClient` のレコードはどちらの型も満たす。
登録の鍵は、db/ と同じくクライアントに含めず、`ClientKeyResolver` が用途ごとに返す。

## withDynamicallyRegisteredClientKeys

`base` になければ動的登録の鍵を返すリゾルバを作る。

作るリゾルバの `findClientKeys()` は、まず `base` に問い合わせ、鍵が 1 つ以上あればそれを返す。
そのため、db/ に鍵があるクライアントには、db/ の鍵を返す。
`base` に鍵がなければ動的登録のストアを探し、登録の `jwks`（RFC 7591 §2）の鍵のうち、その用途（`jwksPurposes` の用途）に割り当てた鍵を返す。
どちらにもないクライアントや、鍵のない用途には、空の鍵の集合を返す（core の `ClientKeyResolver` の約束どおり）。

手がかり（`hint`。検証する JWS の `kid`）は、そのまま `base` に渡す。
`jwks_uri` の鍵は、使うエンドポイントが呼ぶ `getClientKeyResolver()` が、このリゾルバの外側に加える。
そのリゾルバは、この機能が広げた `clientResolver` でクライアントを探すので、動的に登録したものも同じ扱いになる。
