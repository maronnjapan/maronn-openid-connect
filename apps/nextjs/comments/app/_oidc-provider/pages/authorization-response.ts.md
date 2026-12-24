## respondToClient

認可レスポンスで応答し、指定の Cookie を設定する。

レスポンスモードがリダイレクト（`method: 'redirect'`）なら、認可レスポンスのパラメータを含む `location` へ 302 でリダイレクトする。
フォームで送るモード（`method: 'form_post'`）なら、ブラウザがパラメータをリダイレクト URI へ POST するフォームの HTML（`formPostPage()`）を返す。
どちらの場合も、`cookies` の値ごとに `Set-Cookie` ヘッダーを付ける。
