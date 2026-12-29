# ログアウトの確認画面に、要求の誤りを出す

OIDF の RP-Initiated OP の認定では、5 つのテスト（`id_token_hint` が無効なもの 2 つ、`id_token_hint` が無いもの 1 つ、`post_logout_redirect_uri` が登録されていないもの 2 つ）が、要求が無効だと伝えるエラー画面のスクリーンショットを求める（スイートの `ExpectInvalidIdTokenHintErrorPage`、`ExpectIdTokenHintRequiredErrorPage`、`ExpectPostLogoutRedirectUriNotRegisteredErrorPage`）。
これまでの OP は、どの要求にも同じ確認画面を出していたので、画面からは誤りが分からなかった。

確認画面に、`invalid_request` と誤りの説明文を出すようにした。
リダイレクトしないことと、ボタンを押すまでログアウトしないことは変えていない。
RP-Initiated Logout 1.0 §2 は `id_token_hint` が無いときに確認を求め（MUST）、§4 は誤りを伝えることを OP に任せているので、両方を一つの画面で満たす。
エラー画面だけにしてログアウトさせない案と、今の画面のままにする案もあったが、利用者と話して、この形に決めた。

確認画面の文言をセッションの状態で変えないという、これまでの方針は保つ。
誤りは要求の値とクライアントの登録だけで決め、セッションを見ないので、画面からセッションの状態は分からない。

## logoutRequestErrorOf <!-- hono:oidc-provider/features/rp-initiated-logout/decision.ts#logoutRequestErrorOf -->

確認画面に出す誤りを、要求の値とクライアントの登録だけで決めるために足した。
`decideLogoutFlow()` にはセッションのサブジェクトが入るので、誤りの判定をそこに混ぜず、別の関数にした。
`client_id` だけが送られ `id_token_hint` が無い要求も `id_token_hint is missing` にする。この OP は、`id_token_hint` が無いとリダイレクトしないためである。

## respond <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#respond -->

`confirmation` の結果に誤りがあれば、確認画面のビューに渡すために変えた。誤りが無いときは、これまでと同じ引数で呼ぶ。

## processEndSessionRequest <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

確認画面に回すときに、`logoutRequestErrorOf()` で要求の誤りを決め、`confirmation` の結果に入れるために変えた。
すぐにログアウトするかどうかと、確認の Cookie に入れるリダイレクト先は変えていない。

## logoutRequestErrorOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/decision.ts#logoutRequestErrorOf -->

Hono の `logoutRequestErrorOf()` と同じ判定を、Next.js にも足した。

## confirmationScreen <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.ts#confirmationScreen -->

Hono の既定の確認画面と同じく、誤りがあれば見出しを `Error` にして、`invalid_request` と説明文を先に出すために変えた。説明文は、ほかの値と同じく HTML のエスケープをして埋め込む。

## respond <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.ts#respond -->

`confirmation` の結果の誤りを `confirmationScreen()` に渡すために変えた。

## processEndSessionRequest <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

Hono の `processEndSessionRequest()` と同じ変更である。

## defaultLogoutConfirmationPage <!-- hono:oidc-provider/features/rp-initiated-logout/views.tsx#defaultLogoutConfirmationPage -->

誤りがあれば、見出しを `Error` にして `invalid_request` と説明文を先に出し、その下で、それでもログアウトするかを尋ねるために変えた。
OIDF のスイートは、エラー画面のスクリーンショットを求めるので、見出しも `Error` にした。
誤りが無いときの画面は、これまでと同じである。
