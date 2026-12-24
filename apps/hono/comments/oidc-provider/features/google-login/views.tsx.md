## defaultGoogleSignInButton

「Google でログイン」のボタンを描画する。

横線（`<hr />`）の下に、GIS のスクリプト、リダイレクトモードの設定を属性として付けた `g_id_onload` 要素、GIS がボタンに置き換える `g_id_signin` 要素を置く。
ボタンからログインすると、Google がその設定の `login_uri` へ ID トークンを POST で送る。

## googleViews

このリクエストで使うボタンのビューを返す。

アプリが `views` オプションで `googleSignInButton` を差し替えていればそれを、なければ既定のビュー（`defaultGoogleSignInButton`）を返す。
