---
title: "成功の応答に session_state を付ける"
description: session-management の機能を有効にした OP が、どの成功の認可レスポンスに session_state を付け、その値を何から計算するかを、条文から決めて実装したケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Session Management 1.0 §2
  - OIDC Core 1.0 §3.2.2.5
  - OIDC Core 1.0 §3.3.2.5
  - OIDC Session Management 1.0 §3.2
focus: [ response ]
tests:
  - 'apps/hono/src/oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Value › should hash the client, origin, browser state and salt and append the salt'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Value › should hash the client, origin, browser state and salt and append the salt'
  - 'apps/hono/src/oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Value › should change when the browser state changes'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Value › should change when the browser state changes'
  - 'apps/hono/src/oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Salt › should reject a salt with a space or a period'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/session-state.test.ts › computeSessionState › Salt › should reject a salt with a space or a period'
  - 'apps/hono/src/oidc-provider/features/session-management/session-state.test.ts › originOf › should return the scheme, host and non-default port of the URI'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/session-state.test.ts › originOf › should return the scheme, host and non-default port of the URI'
  - 'apps/hono/src/oidc-provider/features/session-management/session-state.test.ts › originOf › should return null for a URI it cannot parse or of another scheme'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/session-state.test.ts › originOf › should return null for a URI it cannot parse or of another scheme'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should add session_state for the client, the origin of the redirect_uri and the browser state of the session'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should salt every response with a new value'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should compute with the origin null for a redirect_uri of a scheme that has no origin'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should add session_state and the browser state cookie to the authorization response'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › authorizationResponseExtrasOf › should hand the response to every feature, layer the parameters and join the cookies in the order of the features'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › authorizationResponseExtrasOf › should return no parameter and no cookie when no feature has an authorizationResponse hook'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › authorizationResponseExtrasOf › should reject with the error an authorizationResponse hook throws'
  - 'apps/hono/src/oidc-provider/session-response.test.ts › sessionResponseExtrasOf › should hand the enabled features the client, the redirect_uri and the session id of the response'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › OAuth 2.0 request without openid › should issue a code for SSO with prior consent to the requested scope'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Single Sign-On › should issue a code when the End-User already consented to the requested scopes'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › prompt=none › should issue a code without interaction for an active session with prior consent'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode=form_post › should post the code, state and iss to the redirect_uri for SSO with prior consent'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Implicit Flow › should redirect with the tokens, the state and iss in the fragment for SSO with prior consent'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Implicit Flow › should post the ID Token, the state and iss for response_mode=form_post'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Hybrid Flow › should redirect with the code, the tokens, the state and iss in the fragment for SSO with prior consent'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode=fragment › should redirect the code, the state and iss in the fragment when the request asks for it'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should post the code in the response_mode of the request object rather than the one of the query'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/page.test.ts › authorizeRoute › Authorization response › should redirect the browser back to the client with the authorization code'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/page.test.ts › authorizeRoute › Form post response › should answer response_mode=form_post with the form that posts the code to the client'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Extras of the features › should add the parameters of the features to the response and their cookies to the outcome'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Extras of the features › should hand the client, the redirect_uri and the session id of the response to the features'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Extras of the features › should add the parameters before the response mode the request asked for encodes the response'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Extras of the features › should hand the extras of the features to the handler of the response type'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Extras of the features › should add nothing when no feature adds to the responses'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › should issue a code, record the consent and answer the client when the End-User approves'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › Implicit Flow › should issue the tokens, record the consent and answer in the fragment when the End-User approves'
  - 'apps/hono/src/oidc-provider/endpoints/consent/pipeline.test.ts › submitConsent › Hybrid Flow › should issue the code and the tokens, record the consent and answer in the fragment when the End-User approves'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/build-authorization-response.test.ts › buildConsentRedirect › Query response mode › should set the cookies it is handed after the one that clears the transaction cookie'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/build-authorization-response.test.ts › buildApprovedConsentRedirect › should add the parameters and the cookies of the features to the response, the code and state winning'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/build-authorization-response.test.ts › buildApprovedConsentRedirect › should ask the features with the session id of the browser session, the client and the redirect URI'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/build-authorization-response.test.ts › buildApprovedConsentRedirect › should put the parameters of the features into the response JWT of a query.jwt transaction'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/response-type.test.ts › implicitResponseTypeHandler › Extras of the features › should put the parameters it is handed into the response before the response mode encodes it'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/response-type.test.ts › implicitResponseTypeHandler › Extras of the features › should keep the parameters of the response when a feature hands one of the same name'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/response-type.test.ts › implicitResponseTypeHandler › Extras of the features › should carry the cookies it is handed in the outcome'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/response-type.test.ts › hybridResponseTypeHandler › Extras of the features › should put the parameters it is handed into the response before the response mode encodes it'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/response-type.test.ts › hybridResponseTypeHandler › Extras of the features › should keep the parameters of the response when a feature hands one of the same name'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/response-type.test.ts › hybridResponseTypeHandler › Extras of the features › should carry the cookies it is handed in the outcome'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Extras of the features › should add the parameters of the features before the ones of the tokens, and their cookies after the one that clears the transaction'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Extras of the features › should hand the client, the redirect_uri and the session id of the response to the features'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Extras of the features › should add the parameters of the features before the ones of the tokens, and their cookies after the one that clears the transaction'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Extras of the features › should hand the client, the redirect_uri and the session id of the response to the features'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should add session_state for the client, the origin of the redirect_uri and the browser state of the session'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should compute with the origin null for a redirect_uri of a scheme that has no origin'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/feature.test.ts › sessionManagement › should add session_state and the browser state cookie to the authorization response'
  - 'apps/nextjs/src/app/_oidc-provider/session-response.test.ts › sessionResponseExtrasOf › should hand the enabled features the client, the redirect_uri and the session id of the response'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › Code of a request that needs no screen › should redirect with the code and store it with the request and the session'
  - 'tests/e2e/specs/session-management.spec.ts › Session Management (Session Management 1.0) › should put session_state into the authorization response and set the browser state cookie that scripts can read'
conformance:
  - oidcc-session-management-rp-initiated-logout
prs: [320]
---

## このページを読む目的

Session Management を有効にした OP が、成功の認可レスポンスに `session_state` を付けることと、その値の計算の入力を、条文から辿るためのページです。
`session_state` は、RP が後で check_session_iframe に送る値で、OP の iframe が同じ値を計算し直せる必要があります。
読むと、どの応答に `session_state` が付くようになったかと、それを確かめたテストが分かります。
このケースは、[check_session_iframe と session_state を出す](../) の 4 つのケースの最初です。
読んだ後は、エラーの応答にも付けるかを選んだ [エラーの応答の session_state](../session-state-in-error/) へ進んでください。

## 判断してほしいこと

このケースは、仕様どおりと見立て、合意を待たずに実装しました。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- 認可コードフロー、インプリシットフロー、ハイブリッドフローの、すべての成功の認可レスポンスに `session_state` を付けること。
- 値を、`client_id`、redirect_uri のオリジン、OP のブラウザ状態、応答ごとのソルトから計算すること。

次の 2 つは、仕様から一つに決まるかを、まだ確かめ切れていません。
選ぶ余地があると考えるなら返してください。

- オリジンを持たない redirect_uri（ネイティブアプリのカスタムスキームなど）への応答にも、文字列 `null` をオリジンとして計算した `session_state` を付けること。この点は 2026-12-15 の問いに含めていません。
- `scope` に `openid` を含まない OAuth 2.0 の認可リクエストへの成功の応答にも、`session_state` とブラウザ状態の Cookie を付けること。`session_state` を付ける場所は、リクエストの `scope` を見ません。§2 が名指す応答は OpenID Connect の Authentication Response なので、OpenID Connect のリクエストでない応答には付けない読み方もできます。この点は、前の記録に書いていませんでした。実装のときに、すでにあったテスト（`OAuth 2.0 request without openid` の「should issue a code for SSO with prior consent to the requested scope」）の期待する応答に `session_state` を足したことで分かりました。

## いま見ているところ

図の「認可レスポンスを返す」の箱です。
親の実装方針の「ブラウザ状態の値と Cookie、session_state を返す関数を browser-state.ts に置いた」で示した `sessionStateResponseOf()` から出てきた検討です。
この関数は、`session.authorizationResponse` のフックとして base の `authorizationResponseExtrasOf()` から呼ばれ、`session_state` のパラメーターとブラウザ状態の Cookie を返します。
`session-response.ts` の `sessionResponseExtrasOf()` が、有効な機能の一覧とブラウザのセッション ID を添えて、`authorizationResponseExtrasOf()` を呼びます。
成功の認可レスポンスを組み立てる次の場所が、`sessionResponseExtrasOf()` を呼び、返ったパラメーターを応答に足し、Cookie を HTTP の応答に付けます。

- 認可エンドポイントの `issue-authorization-code.ts`：認可コードの応答に足します。インプリシットフローとハイブリッドフローのハンドラには、計算した値を渡し、ハンドラがトークンのパラメーターの前に足します。
- 同意の画面の `build-authorization-response.ts` の `buildApprovedConsentRedirect()`：同意の後の認可コードの応答に足します。
- インプリシットフローの `issue-implicit-response.ts` と、ハイブリッドフローの `issue-hybrid-response.ts`：同意の後のトークンの応答に足します。

関わるケースは 2 つです。
エラーの応答に付けるかは、仕様が SHOULD で求めることなので、ケース [エラーの応答の session_state](../session-state-in-error/) で選びました。
計算に使うブラウザ状態がどの値かは、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) で選びました。

## したこと

`session-management` の機能を有効にした OP は、次のようにします。

- ブラウザのセッションでエンドユーザーを認証した成功の認可レスポンスのすべてに、`session_state` のパラメーターを付けます。OP が答える `response_type` のすべてが対象で、`prompt=none` や SSO で画面を出さずに返す応答と、同意の画面の後に返す応答の両方に付けます。パラメーターは、レスポンスモードが応答を組み立てる前に足すので、クエリ、フラグメント、`form_post`、JARM のどれでも、ほかのパラメーターと同じに運ばれます。JARM では、署名した JWT に入ります。
- 機能が足すパラメーターは、OP が組み立てたパラメーターの前に置きます。機能が `code`、`state` やトークンと同じ名前を返しても、OP の値が残ります。
- 値は、`client_id`、応答を受け取る redirect_uri のオリジン（`originOf()`）、OP のブラウザ状態、応答ごとのソルトを空白でつないだ文字列の SHA-256 を 16 進数で表し、`.` とソルトを続けたものです（`computeSessionState()`）。
- ソルトは、応答ごとに 16 バイトの乱数を base64url で表した値です。
- 同じ応答に、ブラウザ状態の Cookie を付けます。Cookie の値と属性は、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) で人が選んだ案 A のとおりです。
- redirect_uri が `http` と `https` 以外のスキームで、`originOf()` が `null` を返すときは、文字列 `null` をオリジンとして計算します。
- セッション ID の無い応答（`sessionId` を返さない `sessionResolver` に差し替えたときなど）には、何も足しません。
- リクエストの `scope` に `openid` があるかは見ないので、OAuth 2.0 の認可リクエストへの成功の応答にも付けます。

## 根拠

実装したのは、成功の認可レスポンスに `session_state` を足すフックです。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. どの応答に `session_state` を付けるか
2. `session_state` の値に、どんな形の決まりがあるか
3. 値を何から計算すれば、iframe が同じ値を計算し直せるか

**なぜこの条文を引くか**：`session_state` を返すことは、Session Management 1.0 の §2 が定めています。
返す応答と強さ、値の形を確かめるために、パラメーターの説明までを引きます。

> When the OP supports session management, it MUST
> also return the Session State as an additional "session_state"
> parameter in the Authentication Response and SHOULD also return the
> Session State as an additional "session_state" parameter in the
> Authentication Error Response. The OpenID Connect Authentication
> Response is specified in Section 3.1.2.5 of OpenID Connect Core 1.0.
> The OpenID Connect Authentication Error Response is specified in
> Section 3.1.2.6 of OpenID Connect Core 1.0.
>
> This parameter is:
>
> session_state
>
> Session State. JSON [RFC7159] string that represents the End-User's
> login state at the OP. It MUST NOT contain the space (" ")
> character. This value is opaque to the RP. This is REQUIRED if
> session management is supported.
>
> — OIDC Session Management 1.0 §2

**この条文から決まること**：Session Management に対応する OP は、成功の認可レスポンス（Authentication Response）に `session_state` を返さなければなりません（MUST）。
エラーの応答に返すのは SHOULD なので、別のケースで選びます。
値は空白を含んではならず（MUST NOT）、RP からは中身の見えない値です。
条文は、成功の認可レスポンスとして、OpenID Connect Core 1.0 の認可コードフローの応答を名指しています。

**なぜこの条文を引くか**：§2 が名指すのは認可コードフローの応答なので、インプリシットフローの成功の応答も同じ Authentication Response にあたるかを、OIDC Core 1.0 で確かめます。

> When using the Implicit Flow, Authentication Responses are made in
> the same manner as for the Authorization Code Flow, as defined in
> Section 3.1.2.5, with the exception of the differences specified in
> this section.
>
> — OIDC Core 1.0 §3.2.2.5

**この条文から決まること**：インプリシットフローの成功の応答も、認可コードフローと同じ Authentication Response で、違いはパラメーターと返し方だけです。
そのため、`id_token` と `id_token token` の成功の応答にも `session_state` を付けます。

**なぜこの条文を引くか**：ハイブリッドフローの成功の応答についても、同じことを OIDC Core 1.0 で確かめます。

> When using the Hybrid Flow, Authentication Responses are made in the
> same manner as for the Implicit Flow, as defined in Section 3.2.2.5,
> with the exception of the differences specified in this section.
>
> — OIDC Core 1.0 §3.3.2.5

**この条文から決まること**：ハイブリッドフローの成功の応答も Authentication Response なので、`code id_token`、`code token`、`code id_token token` の成功の応答にも `session_state` を付けます。

**なぜこの条文を引くか**：値を何から計算するかは、§2 のパラメーターの説明の後に書かれています。
サーバーの計算の入力を決めるために引きます。

> The Session State value is initially calculated on the server. The
> same Session State value is also recalculated by the OP iframe in the
> User Agent. The generation of suitable Session State values is
> specified in Section 3.2, and is based on a salted cryptographic hash
> of Client ID, origin URL, and OP User Agent state. For the origin
> URL, the server can use the origin URL of the Authentication
> Response, following the algorithm specified in Section 4 of RFC 6454
> [RFC6454].
>
> — OIDC Session Management 1.0 §2

**この条文から決まること**：値は、サーバーが最初に計算し、iframe が同じ値を計算し直します。
入力は Client ID、オリジン、OP のブラウザ状態で、ソルトを付けた暗号学的なハッシュにします。
オリジンには、認可レスポンスのオリジン、つまり応答を受け取る redirect_uri のオリジンを使えます。
`originOf()` は、redirect_uri からこのオリジンを求める関数です。

**なぜこの条文を引くか**：iframe が何から計算し直すかは、OP の iframe を定める §3.2 が決めています。
サーバーの計算の入力を、iframe の入力に合わせるために引きます。

> The OP iframe has access to User Agent state at the OP (in a cookie
> or in HTML5 storage) that it uses to calculate and compare with the
> OP session state that was passed by the RP. The OP iframe MUST
> recalculate it from the previously obtained Client ID, the source
> origin URL (from the postMessage), and the current OP User Agent
> state. The session state includes all of this information for
> privacy reasons, so that different clients active in the same User
> Agent have distinct session state values.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：iframe は、Client ID、メッセージの送り主のオリジン、いまのブラウザ状態から計算し直さなければなりません（MUST）。
RP のページが redirect_uri と同じオリジンにあれば、送り主のオリジンは redirect_uri のオリジンと一致するので、サーバーも redirect_uri のオリジンで計算します。
Client ID を入れるので、同じブラウザでも、クライアントごとに値が変わります。
計算の式（SHA-256 と 16 進数、ソルトのつなぎ方）は、iframe と同じ式であればよく、RP から中身は見えないので、OP の振る舞いではなく実装の判断として、親の実装方針に書きました。

引いた条文を合わせて読むと、成功の認可レスポンスのすべてに `session_state` を付けることは MUST で、インプリシットフローとハイブリッドフローの応答も含まれます。
値の入力も、iframe が計算し直す入力に合わせるので、選ぶ余地はありません。
残るのは、ブラウザ状態の値と、オリジンを持たない redirect_uri の扱いです。
ブラウザ状態の値は、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) で選びました。
オリジンを持たない redirect_uri には、MUST に従って `session_state` を付け、オリジンには文字列 `null` を使いました。
そのような redirect_uri だけを登録したクライアントのメッセージは、iframe がオリジンを確かめて断るので（[check_session_iframe の応答](../check-session-iframe/)）、この値が比べられることはありません。

## 確かめ方

次のテストで確かめています。

- `features/session-management/session-state.test.ts`（Hono と Next.js）：`computeSessionState()` が、`client_id`、オリジン、ブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 の 16 進数に `.` とソルトを続けた値を返すこと、ブラウザ状態が変わると値が変わること、空白か `.` を含むソルトを断ることを確かめます。`originOf()` が既定のポートを省いたオリジンを返すことと、解析できない URI と `http`・`https` 以外のスキームで `null` を返すことも確かめます。
- `apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts` の `sessionStateResponseOf` のテスト：`session_state` が、`client_id`、redirect_uri のオリジン、そのセッションのブラウザ状態から `computeSessionState()` で計算した値であること、応答ごとにソルトが変わること、カスタムスキームの redirect_uri では文字列 `null` をオリジンとして計算することを確かめます。
- `feature.test.ts` の「should add session_state and the browser state cookie to the authorization response」：機能のフックが `session_state` と Cookie を返すことを確かめます。
- `features/feature.test.ts` の `authorizationResponseExtrasOf` と、`session-response.test.ts` の `sessionResponseExtrasOf` のテスト：機能のフックに応答の `client_id`、redirect_uri、セッション ID を渡し、返ったパラメーターと Cookie を機能の順につなぐこと、フックが無ければ何も足さないこと、フックが投げた誤りをそのまま投げることを確かめます。
- 認可エンドポイントの `pipeline.test.ts` と `page.test.ts`：SSO と `prompt=none` の認可コードの応答、`form_post` とフラグメントのレスポンスモード、Request Object の `response_mode`、インプリシットフローとハイブリッドフローの応答のそれぞれに、`session_state` が付くことを確かめます。`OAuth 2.0 request without openid` のテストは、`openid` の無いリクエストの応答にも付くことを確かめています。
- `issue-authorization-code.test.ts` の `Extras of the features` のテスト：機能が足すパラメーターを、レスポンスモードが応答を組み立てる前に入れること、Cookie を結果に付けること、インプリシットフローとハイブリッドフローのハンドラに渡すことを確かめます。
- 同意の画面の `pipeline.test.ts` と `build-authorization-response.test.ts`：認可コードフロー、インプリシットフロー、ハイブリッドフローの同意の後の応答に `session_state` が付くこと、`code` と `state` が機能の値に負けないこと、`query.jwt` では署名した JWT に入ることを確かめます。
- インプリシットフローとハイブリッドフローの `response-type.test.ts` と、`issue-implicit-response.test.ts`・`issue-hybrid-response.test.ts` の `Extras of the features` のテスト：機能のパラメーターをトークンのパラメーターの前に入れ、同じ名前ではトークンの値が残ること、Cookie を結果に運ぶことを確かめます。
- Next.js の `browser-state.test.ts`、`feature.test.ts`、`session-response.test.ts` と、`apps/nextjs/src/app/authorize/route.test.ts` の「should redirect with the code and store it with the request and the session」：Hono と同じことを確かめ、認可エンドポイントの応答に `session_state` と Cookie が付くことを確かめます。
- E2E の `tests/e2e/specs/session-management.spec.ts` の「should put session_state into the authorization response and set the browser state cookie that scripts can read」：ブラウザでログインした後の認可レスポンスに、16 進数 64 文字、`.`、22 文字のソルトの形の `session_state` が付くことを確かめます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-rp-initiated-logout`：最初の認可の後、認可レスポンスから `session_state` を読み、無ければその場で止まります。読んだ値を check_session_iframe に送り、`unchanged` が返ることを確かめます。実装の後に、Hono の Cloudflare のサンプルで、OP が答える 6 つの `response_type` のそれぞれについて手元で走らせ、どれも通りました。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`computeSessionState()` と `originOf()` を `packages/experimental` から同じ機能の `session-state.ts` へ移したので、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
