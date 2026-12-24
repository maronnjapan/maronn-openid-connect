## key

部分をエンコードしてつなぎ、ストアのキーを返す。

各部分を `encodeURIComponent()` でエンコードし（部分の中のコロンは `%3A` になる）、コロンでつないで `KEY_PREFIX` の後ろに付ける。
例えば `key('client', 'a:b')` は `oidc:client:a%3Ab` を返す。
リクエストから来た値にコロンが含まれていても、ほかのキーと同じ文字列にはならない。

## UserRecord.federated_identities

The Federated_identity records of the user, each found through keys.federatedIdentity().
