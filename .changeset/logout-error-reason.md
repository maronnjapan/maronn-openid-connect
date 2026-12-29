---
'@maronn-openid-connect/cli': minor
---

`rp-initiated-logout` の確認画面に、ログアウトの要求の誤りを出すようにした。リダイレクトしないことと、ボタンを押すまでログアウトしないことは変わらない。

- 誤りは 3 つで、`invalid_request` と次の説明文を見出しの下に出し、その下で、それでもログアウトするかを尋ねる。`id_token_hint is not valid`（`id_token_hint` を検証できない）、`id_token_hint is missing`（`post_logout_redirect_uri` だけが送られた）、`post_logout_redirect_uri is not registered`（`id_token_hint` のクライアントが登録していない）。
- 誤りは要求の値とクライアントの登録だけで決まり、OP のセッションを見ない。画面からセッションの状態が分かることはない。
- `views` の `logoutConfirmationPage` の引数に、省略できる `error`（`error` と `errorDescription`）を足した。確認画面を差し替えたアプリは、そのまま動く。誤りを出すときは `error` を読む。
