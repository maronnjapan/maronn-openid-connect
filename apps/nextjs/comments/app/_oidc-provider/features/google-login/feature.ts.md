## readGoogleLoginConfig

環境変数から「Google でログイン」の設定を読んで返す。

クライアント ID は `GOOGLE_CLIENT_ID` から読み、`GOOGLE_CLIENT_ID` がなければ `undefined` を返す。
`GOOGLE_HOSTED_DOMAIN` があれば `hostedDomain` に入れ、そのドメインの組織のアカウントだけを受け入れるようにする。
