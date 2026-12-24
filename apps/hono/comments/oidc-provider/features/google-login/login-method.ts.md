## buildGoogleSignIn

`nonce` を発行し、GIS の設定の属性を組み立てて返す。

返すのは、ログイン画面の `g_id_onload` 要素に付ける属性である。
`config.googleLogin` が設定されていなければ、`nonce` を発行せずに `undefined` を返す。

ログインフォームを描画するたびに、このトランザクションに対応付けた新しい `nonce` を発行する。
リダイレクトモードの POST にはトランザクションを示す値がほかにないので、`login_uri` の処理（`endpoints/login-google/`）は、Google が ID トークンに入れて返すこの `nonce` から認可リクエストを特定する。
`hostedDomain` が一つの文字列のときだけ、アカウントの選択をそのドメインに絞る（`data-hd`）。
