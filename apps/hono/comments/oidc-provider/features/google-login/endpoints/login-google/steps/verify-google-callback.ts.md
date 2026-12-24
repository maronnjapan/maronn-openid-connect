## verifyGoogleLoginCallback

POST を検証し、ユーザーとトランザクションを特定する。

`handleGoogleLoginRedirect()` で POST を検証してトランザクション ID と Google アカウントを取り出し、`resolveGoogleLoginSubject()` でアカウントに対応する OP のサブジェクトを取得して、その二つを返す。
検証器、`nonce` のストア、アカウントのリゾルバは依存（`deps`）から、Cookie とフォームの値は `input` から受け取る。

検証に失敗して `GoogleLoginError` が投げられたときは、エラーコード、メッセージ、ステータスコードを入れたエラー（`kind: 'error'`）を返す。
呼び出し側はこのエラーをクライアントにリダイレクトせず、OP のエラーページに表示する。
`nonce` を検証するまでは、どのトランザクションの POST なのか OP には分からないためである。
`GoogleLoginError` 以外のエラーはそのまま投げる。

[^1]: Cookie とボディの `g_csrf_token` の照合、ID トークンの検証、`nonce` によるトランザクションの特定を、この順に行う。照合を検証より先に行うのは、サーバー側で ID トークンを検証する手順を示した Google のドキュメントに従うためである。`nonce` を最後に使うのは、検証を通らないトークンでレコードが消費されないようにするためである。
