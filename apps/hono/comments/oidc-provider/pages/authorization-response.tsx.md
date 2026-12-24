## respondToClient

認可レスポンスで応答し、指定の Cookie を設定する。

レスポンスモードがリダイレクト（`method: 'redirect'`）なら、認可レスポンスのパラメータを含む `location` へ 302 でリダイレクトする。
フォームで送るモード（`method: 'form_post'`）なら、ビューの `formPostPage` で、ブラウザがパラメータをリダイレクト URI へ POST するフォームの HTML を返す。
どちらの場合も、`cookies` の値ごとに `Set-Cookie` ヘッダーを付ける。

[^1]: フォームの HTML を、保存を禁じるヘッダーを付けて描画する。この応答は一度しか使わないので、ブラウザも中継サーバーも保存や再利用をしてはならない（OAuth 2.0 Form Post Response Mode §2 の MUST NOT）。ヘッダーは同じ仕様の付録 A のものに合わせる。
