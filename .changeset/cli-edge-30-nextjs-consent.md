---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの同意画面（`app/consent/page.tsx`）と、同意の判断の送信先（`app/consent/decision/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`route.ts` の `submitConsent(deps, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/endpoints/consent/steps/` のステップを呼ぶ。ページは、同じ `load-transaction` と `describe-consent-screen` のステップで、表示するトランザクションと内容を決める。これらのステップと、同じフォルダの `screen.ts`、`request.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。ページの `headers()` と `searchParams`、フォームの値は、`app/consent/request.ts` がステップの入力にする。ページと `POST` は `provider.ts` の `dependencies()` で依存を受け取る。`endpoint.ts` のステップの並びも、ステップの `meta` と同じ値を読み書きする形になる。

- 認可レスポンスの型（`AuthorizationResponse`、`AuthorizationResponseMode`、`AuthorizationResponseModeHandler`）、保存したトランザクションからレスポンスモードを戻す `restoreResponseMode(deps, transaction)`、クエリで返す `plainQueryResponse()` は、`app/authorize/response-mode.ts` から、Hono などと同じ内容の `_oidc-provider/endpoints/authorize/response-mode.ts` に移る。機能が `authorize.responseModes` に足すレスポンスモードの `restore(deps, input)` は、依存を受け取り、レスポンスモードを同期で返す。jarm の機能の `selectJarmSigningKey(deps)` は、RS256 の鍵を依存の `signingKeys` から選ぶ。
- 認可レスポンスでクライアントに応答する `respondToClient()` は、`_oidc-provider/http.ts` に移る。
- implicit-flow と hybrid-flow の機能が同意の判断で動かすブロックは、Hono などと同じ `_oidc-provider/features/<id>/steps/issue-implicit-response.ts`（`issueImplicitConsentResponse(deps, input)`）と `issue-hybrid-response.ts`（`issueHybridConsentResponse(deps, input)`）を呼び、応答の代わりに結果（`ConsentOutcome`）を受け取る。トークンを発行する関数（`issueImplicitTokens()`、`issueHybridTokens()` など）は、使う依存を受け取り、`tokens.ts` も Hono などと同じ内容になる。`/authorize` がこれらの機能で応答するときは、`dependencies()` で依存を取り出して呼ぶ。
- `_oidc-provider/transaction.ts`（`requireTransaction()`）、`app/authorize/response-mode.ts`、`_oidc-provider/features/implicit-flow/consent.ts`、`_oidc-provider/features/hybrid-flow/consent.ts` は生成しなくなる。

署名鍵を読み込めないとき、同意画面はトランザクションを読む前にエラー画面（`server_error`）を描き、同意の判断の送信先はフォームを読む前に 503 の `server_error` で応答するようになる（今までは、同意画面と認可コードの発行は鍵を読まずに続け、鍵を使う応答（implicit-flow、hybrid-flow、JARM）だけがエラーページへ 303 でリダイレクトしていた）。Hono などと同じく、鍵を使わない処理も止める。エラーページに出す説明は Hono などと同じになる。トランザクションの Cookie が無いときは「No authorization request is in progress in this browser. Start again from the application.」（エラーコードは今までどおり `invalid_transaction_binding`）、トランザクションが無いか期限切れのときは「Auth transaction not found. The session may have expired.」（同じく `transaction_not_found`）である。

認可レスポンスの作り方も Hono などと揃う。値が空文字列のパラメータは、同意の判断が返すクエリのリダイレクトと、`form_post` のフォーム（`/authorize` が返すものを含む）に入れない（今までは空の値のまま入れていた）。トランザクションに保存したレスポンスモードを戻せないとき（トランザクションが残っている間にその機能を無効にしたとき、JARM で RS256 の鍵が無いとき）は、Hono などと同じく、エラーページへリダイレクトせずに例外を投げる。ほかの応答（ページの 404、エラーページへの 303、ログインが済んでいないときのログイン画面への 303、認可レスポンス）は変わらない。

生成した後で `consent/page.tsx` や `consent/decision/route.ts`、消えたファイルを変えていたら、同じ変更を対応するステップに移す。独自のレスポンスモードを `authorize.responseModes` に足している場合は、`restore(input)` を `restore(deps, input)` に変え、署名鍵は `input.loadSigningKeys()` の代わりに依存（`deps.signingKeys` など）から読み、レスポンスモードを同期で返す。
