---
"@maronn-openid-connect/core": minor
"@maronn-openid-connect/experimental": patch
"@maronn-openid-connect/cli": minor
---

CLI の `--fapi2` で既存の認証、PAR、PKCE、mTLS、DPoP などの設定をまとめて選べます。`--enable request-object,jarm` を加えると、PAR の署名付き要求と署名付きの認可応答が必須になります。PS256 の検証に対応し、JARM と署名付き照会に ES256 を選べるようにしました。通常の生成では従来の選択を保ちます。認可応答は登録済みクエリの符号化を保持し、DPoP の有効期間と要求オブジェクトの未対応の JOSE ヘッダーも検証します。

PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。

旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。
