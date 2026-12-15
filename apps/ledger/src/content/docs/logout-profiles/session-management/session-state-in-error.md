---
title: "エラーの応答の session_state"
description: session-management の機能を有効にした OP が、redirect_uri へ返すエラーの認可レスポンスにも session_state を付けるかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC Session Management 1.0 §2
  - OIDC Session Management 1.0 §3.2
focus: [ response ]
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

エラーの認可レスポンスにも `session_state` を付けるかを決めるためのページです。
前のケース [成功の応答に session_state を付ける](./session-state-in-response/) は、成功の応答に付けることを、仕様どおりと見立てました。
エラーの応答に付けることは、仕様が SHOULD で求めていて、付けない道も残っています。
2 つの案を比べたので、どちらにするかを選んでください。
読んだ後は、ブラウザ状態の置き場所を選ぶ [OP のブラウザ状態の置き場所](./browser-state-cookie/) へ進んでください。

## 判断してほしいこと

- 「比べた案」の案 A と案 B のどちらにするか。

2026-12-15 に、会話で問い 9 の後半として、案 A を推して尋ねました。
同じ日に問い 9 の前半（[OP のブラウザ状態の置き場所](./browser-state-cookie/)）の案を出し直したときも、この後半の推す案は変えていません。
答えはまだです。

## いま見ているところ

図の「認可レスポンスを返す」の箱のうち、redirect_uri へ返すエラーの応答です。
親の実装方針では、`session.authorizationResponse` のフックを読む `authorizationResponseExtrasOf()` を、成功の認可レスポンスを組み立てる場所からだけ呼ぶ計画です。
エラーの応答を組み立てる場所からは呼びません。
このケースは、その「呼ばない」を選ぶところです。

エラーの認可レスポンスは、認可エンドポイントでは `buildErrorResponse()`（`endpoints/authorize/outcome.ts`）で組み立てます。
この関数を呼ぶのは、`respond-error.ts`、`authenticate-silently.ts`、`validate-prompt-combination.ts`、`verify-id-token-hint.ts` の 4 つのステップです。
同意の画面でエンドユーザーが拒んだときは、`deny-authorization.ts` が `buildConsentRedirect()` で `access_denied` の応答を組み立てます。
同じ `buildConsentRedirect()` は、同意の後の成功の応答にも使われるので、親の実装方針では、関数の中ではなく、成功の応答を返す呼び出し元でフックを読みます。
インプリシットフローとハイブリッドフローに、ほかにエラーの応答を組み立てる場所があるかは、すべては確かめていません。

## したこと

まだ合意していません。
推す案 A を、提案として書きます。

`session_state` は、成功の認可レスポンスにだけ付けます。
redirect_uri へ返すエラーの応答（`login_required`、`consent_required`、`access_denied` など）には付けず、ブラウザ状態の Cookie も置きません。
エラーの応答は、機能を有効にしない OP と同じです。

## 根拠

実装するのは、`session.authorizationResponse` のフックを、どの応答を組み立てる場所から呼ぶかです。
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
- **案 B**：redirect_uri へ返すエラーの応答にも付け、値はリクエストごとに新しいソルトで計算する。得るもの：SHOULD に従う。RP は、エラーの後も check_session_iframe でセッションの変化を待てる。失うもの：エラーの応答を組み立てる場所のすべてに、フックの呼び出しを足す。ログインしていないブラウザにもブラウザ状態が要るので、エラーの応答でも Cookie を置くことになる。[OP のブラウザ状態の置き場所](./browser-state-cookie/) の案 A では、Cookie の無いブラウザで iframe が `error` を返すので、Cookie を置かなければ、付けた `session_state` は使えない。

## 確かめ方

テストは、実装するときに書く予定です。

- 案 A：認可エンドポイントのエラーの応答のテスト（`respond-error.test.ts` など）と同意の拒否のテスト（`deny-authorization.test.ts`）に、機能を有効にしても `session_state` が付かず、ブラウザ状態の Cookie も無いことを確かめるテストを足します。
- 案 B：同じテストで、エラーの応答に `session_state` が付くことと、2 回のリクエストで値が違うことを確かめます。

OIDF Conformance Suite には、このケースを確かめるモジュールはありません。
Suite は、エラーの認可レスポンスに `session_state` があっても、想定外のパラメーターとは扱いません（`CheckForUnexpectedParametersInErrorResponseFromAuthorizationEndpoint`）。
Session OP の認定計画の 2 つのモジュールは、エラーの応答を確かめません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 9 の後半は、前の案のまま session_state を成功の応答にだけ付けてよいと答えた。

## 経緯

- この対応の PR で、記録を足した。
