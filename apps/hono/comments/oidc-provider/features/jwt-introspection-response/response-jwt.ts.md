## createIntrospectionResponseJwt

RFC 9701 の照会応答を指定の方式で署名し、鍵が一致しなければ拒否する。

[^1]: クレームは、必須の `iss`、`aud`、`iat`（RFC 9701 §5）と `token_introspection` だけにする。RFC 7662 のメンバーは `token_introspection` の中に入れ、トップレベルには展開しない（RFC 9701 §8.1）。
