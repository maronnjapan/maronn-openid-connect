## extendDynamicClientRegistrationConfig

`base` に `additions` を反映した新しい設定を返す。

`base` には生成された既定の設定を、`additions` には `applyOidc()` の `dynamicClientRegistration` オプションを渡す。
`base` は書き換えない。

一覧と表は置き換えずに追加するので、デプロイごとの設定は、生成されたコードが許す値を繰り返し書かずに広げられる。
`tokenEndpointAuthMethods`、`grantTypes`、`jwksPurposes` には指定した値を重複なく加え、`customClientMetadata` には指定した検証関数を加える（生成された検証関数と同じ名前なら、生成されたほうを置き換える）。
それ以外の項目（数値の設定と検証関数）は指定した値で置き換え、省いた項目と `undefined` の項目は `base` の値のまま残す。
生成された一覧から値を除くときや、上で設定した検証関数を外すときは、config.ts を直接編集する。
