---
title: "エラーの応答の session_state"
description: session-management の機能を有効にした OP が、redirect_uri へ返すエラーの認可レスポンスには session_state を付けないと決めたケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Session Management 1.0 §2
  - OIDC Session Management 1.0 §3.2
focus: [ response ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › prompt=none › should answer consent_required without session_state and without the browser state cookie for an active session without consent'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › prompt=none › should redirect login_required and keep no transaction when no session is active'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › should answer access_denied to the client when the End-User denies'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › Implicit Flow › should answer access_denied in the fragment when the End-User denies'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › Hybrid Flow › should answer access_denied in the fragment when the End-User denies'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Extras of the features › should add nothing to an error response'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Extras of the features › should add nothing to an error response'
  - 'apps/hono/src/oidc-provider/session-response.test.ts › sessionResponseExtrasOf › should add nothing and ask no feature for a response without a browser session'
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

エラーの認可レスポンスにも `session_state` を付けるかを決めたページです。
前のケース [成功の応答に session_state を付ける](../session-state-in-response/) は、成功の応答に付けることを、仕様どおりと見立てました。
エラーの応答に付けることは、仕様が SHOULD で求めていて、付けない道も残っています。
2 つの案を比べ、人が選んだ案 A のとおりに、エラーの応答には付けないように実装しました。
読むと、エラーの応答を組み立てるどの場所が `session_state` を付けないかと、それを確かめたテストが分かります。
読んだ後は、ブラウザ状態の置き場所を選んだ [OP のブラウザ状態の置き場所](../browser-state-cookie/) へ進んでください。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 9 の後半として、案 A を推して尋ねました。
同じ日に問い 9 の前半（[OP のブラウザ状態の置き場所](../browser-state-cookie/)）の案を出し直したときも、この後半の推す案は変えず、人が案 A を選びました。
その案 A のとおりに実装しました。
読み返して、「したこと」の実装が、合意したときの理解と合っているかを確かめてください。

合意の前のこの記録は、インプリシットフローとハイブリッドフローに、ほかにエラーの応答を組み立てる場所があるかを、すべては確かめていませんでした。
実装のときに確かめた結果を「いま見ているところ」に足したので、漏れが無いかを見てください。

## いま見ているところ

図の「認可レスポンスを返す」の箱のうち、redirect_uri へ返すエラーの応答です。
親の実装方針では、`session.authorizationResponse` のフックを、`session-response.ts` の `sessionResponseExtrasOf()` を通して、成功の認可レスポンスを組み立てる場所からだけ呼びます。
エラーの応答を組み立てる場所からは呼びません。
このケースは、その「呼ばない」を選んだところです。

エラーの認可レスポンスを組み立てる場所と、そこで `session_state` が付かない理由は、次のとおりです。

- 認可エンドポイント：`buildErrorResponse()`（`endpoints/authorize/outcome.ts`）で組み立てます。この関数を呼ぶのは、`respond-error.ts`、`authenticate-silently.ts`、`validate-prompt-combination.ts`、`verify-id-token-hint.ts` の 4 つのステップで、どれも機能のフックを呼びません。
- 認可エンドポイントで、インプリシットフローとハイブリッドフローのハンドラが発行に失敗したとき：`issue-authorization-code.ts` は、ハンドラを呼ぶ前に `sessionResponseExtrasOf()` で足すものを計算して渡します。ハンドラは発行できないときに投げ、足すものを使いません。投げた誤りは、`respond-error.ts` のステップが受け取り、`buildErrorResponse()` で応答します。
- 同意の画面でエンドユーザーが拒んだとき：`deny-authorization.ts` が `buildConsentRedirect()` で `access_denied` の応答を組み立てます。成功の応答は、同意の後に `buildApprovedConsentRedirect()` が、フックを読んでから `buildConsentRedirect()` に渡します。`buildConsentRedirect()` は、受け取ったものだけを付けます。
- 同意の後に、インプリシットフローとハイブリッドフローがトークンを発行できなかったとき：`issue-implicit-response.ts` と `issue-hybrid-response.ts` は、`AuthorizationError` を受けたら、フックを呼ぶ前にエラーの応答を返します。

## したこと

人が選んだ案 A を、次のとおり実装しました。

`session_state` は、成功の認可レスポンスにだけ付けました。
redirect_uri へ返すエラーの応答（`login_required`、`consent_required`、`access_denied` など）には付けず、ブラウザ状態の Cookie も置きません。
エラーの応答は、機能を有効にしない OP と同じです。

## 根拠

実装したのは、`session.authorizationResponse` のフックを、どの応答を組み立てる場所から呼ぶかです。
これを決めるには、仕様が、エラーの応答への `session_state` をどの強さで求めていて、返すなら何が要るかを確かめる必要がありました。

**なぜこの条文を引くか**：§2 が、成功の応答とエラーの応答のそれぞれに、`session_state` を返す強さを書いています。

> When the OP supports session management, it MUST
> also return the Session State as an additional "session_state"
> parameter in the Authentication Response and SHOULD also return the
> Session State as an additional "session_state" parameter in the
> Authentication Error Response.
>
> — OIDC Session Management 1.0 §2

**この条文から決まること**：成功の応答に返すのは MUST で、エラーの応答に返すのは SHOULD です。
エラーの応答に返さなくても仕様に反しないので、返すかどうかに選ぶ余地があります。

**なぜこの条文を引くか**：エラーの応答に返すときの値の決まりは、§3.2 に書かれています。
返すときに何が要るかを確かめるために引きます。

> In the case of an unsuccessful Authentication Request that results in
> an Authentication Error Response as specified in Section 3.1.2.6 of
> OpenID Connect Core 1.0, the value of the session state returned
> SHOULD vary with each request. However, the User Agent session state
> need not change unless a meaningful event happens. In particular,
> many values of session state can be simultaneously valid, for
> instance by the introduction of random salt in the session states
> issued in response to unsuccessful Authentication Requests.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：エラーの応答の `session_state` は、リクエストごとに変わるべきで（SHOULD）、ランダムなソルトで変えられます。
ブラウザ状態は、意味のある出来事が無ければ変えなくてよいとされています。
つまり、エラーの応答の `session_state` も、成功の応答と同じく、OP のブラウザ状態から計算します。
エラーの応答は、ログインしていないブラウザにも返ります（`prompt=none` で、セッションが無いときの `login_required` など）。
そのブラウザには、ブラウザ状態の Cookie がまだありません。

引いた条文を合わせて読むと、エラーの応答への `session_state` は SHOULD で、返すなら、ログインしていないブラウザにもブラウザ状態が要ります。
返すかどうかに、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：成功の認可レスポンスにだけ付け、エラーの応答には付けない。得るもの：フックを呼ぶのは成功の応答を組み立てる場所だけで、エラーの応答を組み立てる場所（認可エンドポイントの 4 つのステップと、同意の拒否）は変わらない。ログインしていないブラウザに Cookie を置かない。認定の検査は、エラーの応答の `session_state` を求めていない。失うもの：SHOULD に従わない。`prompt=none` で `login_required` を受けた RP は、エンドユーザーが後から OP でログインしたことを check_session_iframe で知れず、自分で `prompt=none` を送り直すことになる。
- **案 B**：redirect_uri へ返すエラーの応答にも付け、値はリクエストごとに新しいソルトで計算する。得るもの：SHOULD に従う。RP は、エラーの後も check_session_iframe でセッションの変化を待てる。失うもの：エラーの応答を組み立てる場所のすべてに、フックの呼び出しを足す。ログインしていないブラウザにもブラウザ状態が要るので、エラーの応答でも Cookie を置くことになる。[OP のブラウザ状態の置き場所](../browser-state-cookie/) の案 A では、Cookie の無いブラウザで iframe が `error` を返すので、Cookie を置かなければ、付けた `session_state` は使えない。

## 確かめ方

次のテストで、session-management の機能を有効にした OP のエラーの応答に、`session_state` もブラウザ状態の Cookie も付かないことを確かめています。

- `apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts` の `prompt=none` の 2 つのテスト：セッションはあるが同意が無いときの `consent_required` と、セッションが無いときの `login_required` の応答が、`error`、`error_description`、`state`、`iss` だけを持つことを確かめます。`consent_required` のテストは、結果に Cookie が無いことも確かめます。
- `apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts` の、エンドユーザーが拒んだときの 3 つのテスト：認可コードフロー、インプリシットフロー、ハイブリッドフローのそれぞれで、`access_denied` の応答の URL がそのまま一致し、Cookie がトランザクションの Cookie を消すものだけであることを確かめます。
- `issue-implicit-response.test.ts` と `issue-hybrid-response.test.ts` の「should add nothing to an error response」：トークンを発行できなかったときの応答に `session_state` が無く、機能のフックが呼ばれないことを確かめます。
- `apps/hono/src/oidc-provider/session-response.test.ts` の「should add nothing and ask no feature for a response without a browser session」：ブラウザのセッションが無い応答には、何も足さず、機能も呼ばないことを確かめます。

OIDF Conformance Suite には、このケースを確かめるモジュールはありません。
Suite は、エラーの認可レスポンスに `session_state` があっても、想定外のパラメーターとは扱いません（`CheckForUnexpectedParametersInErrorResponseFromAuthorizationEndpoint`）。
Session OP の認定計画の 2 つのモジュールは、エラーの応答を確かめません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 9 の後半は、前の案のまま session_state を成功の応答にだけ付けてよいと答えた。

## 経緯

- PR #320 で、記録を足し、実装した。
