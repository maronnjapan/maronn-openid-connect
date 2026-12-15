---
title: "ID Token に sid を入れる"
description: Front-Channel Logout か Back-Channel Logout の機能を有効にした OP が、ブラウザのセッションから発行する ID Token に sid を入れるかと、どの ID Token に入れるかを決めたケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Back-Channel Logout 1.0 §2.1
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC Core 1.0 §2
focus: [ idtoken ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts › issueIdToken › sid › should put the sid of the session of the code into the ID Token when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts › issueIdToken › sid › should put the sid of the session into the ID Token of an online refresh token'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts › issueIdToken › sid › should leave sid out when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should hand the sid of the session to the handler of the response type, and record the client once it answers'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should hand no sid to the handler of the response type and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/response-type.test.ts › implicitResponseTypeHandler › sid › should put the sid it is handed into the ID Token'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/response-type.test.ts › hybridResponseTypeHandler › sid › should put the sid it is handed into the ID Token'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/tokens.test.ts › issueImplicitTokens › sid › should put the sid it is given into the ID Token of %s'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/tokens.test.ts › issueImplicitTokens › sid › should leave sid out when it is given none'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/tokens.test.ts › issueHybridTokens › sid › should put the sid it is given into the ID Token of %s'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/tokens.test.ts › issueHybridTokens › sid › should leave sid out when it is given none'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Session identification › should put the sid of the session into the ID Token and record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Session identification › should put no sid into the ID Token and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Session identification › should put the sid of the session into the ID Token and record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Session identification › should put no sid into the ID Token and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › idTokenSidOf › should return the sid of the session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › idTokenSidOf › should return undefined when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should not have the provider identify the browser sessions to the clients'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
prs: [320]
---

## このページを読む目的

ログアウトの機能を有効にした OP が、どの ID Token に `sid` を入れるかと、その根拠の条文を確かめるためのページです。
OP が discovery でセッションの対応を示すと、その OP が発行する ID Token にも `sid` が入ると、仕様は書いています。
そのため、入れること自体には選ぶ余地がないと見立て、合意を待たずに実装しました。
値の作り方は次のケース [sid の作り方](../sid-derivation/) で、`offline_access` の refresh token の扱いは [offline の refresh token で出す ID Token の sid](../offline-refresh-sid/) で、2026-12-15 に人が選びました。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装しました。
次の点を確かめてください。

- discovery でセッションの対応を示す OP は、ブラウザのセッションから発行するすべての ID Token に `sid` を入れる、という読み方でよいか。
- Session Management だけを有効にした OP の ID Token には `sid` を入れない、という扱いでよいか。Session Management 1.0 は `sid` に触れておらず、OIDC Core 1.0 は、ID Token にほかのクレームを入れることを認めているだけで、求めてはいません。問い 9 で人が案 A を選び（2026-12-15）、ブラウザ状態の値に `sid` を使わなくなったので、`session-management` の機能には `session.identifiesSessions` を付けませんでした。
- CIBA とデバイス認可グラントの ID Token に `sid` を入れないことでよいか。下の「根拠」に書いたとおり、条文は ID Token を限っていないので、ここには選ぶ余地があるかもしれません。この点は 2026-12-15 の問いに含めていないので、選ぶ必要があると考えるなら返してください。そのときは、このケースから分けて、選ぶ必要があるケースにします。

## いま見ているところ

図の「ID Token を発行する」の箱です。
親の実装方針 [ID Token に sid を入れる](../) の「ID Token に入れる sid を決める関数を logged-in-clients.ts に置いた」で示した `idTokenSidOf()` と、その値を ID Token に入れる 3 か所から出てきた検討です。
`idTokenSidOf()` は、`identifiesSessionsOf(features)` が `true` で、かつセッション ID が分かるときだけ、`sid` の値を返します。
値を入れる 3 か所は、トークンエンドポイントの `issue-id-token` ステップ、インプリシットフローの `issueImplicitTokens()`、ハイブリッドフローの `issueHybridIdToken()` です。
このケースは、そのうち、どの ID Token に `sid` を入れるかを決めます。

`sid` の値をどう作るかは [sid の作り方](../sid-derivation/) が、`offline_access` の refresh token で出し直す ID Token に入れるかは [offline の refresh token で出す ID Token の sid](../offline-refresh-sid/) が決めています。
discovery の `backchannel_logout_session_supported` と `frontchannel_logout_session_supported` の値は、[バックチャネルの discovery の値](../../backchannel-logout/backchannel-discovery/) と [フロントチャネルの discovery の値](../../frontchannel-logout/frontchannel-discovery/) が決めています。
この OP は、どちらも `true` にしました。

## したこと

`frontchannel-logout` か `backchannel-logout` を有効にした OP は、ブラウザのセッション ID を受け取る次の ID Token に、`sid` クレームを入れるようにしました。

- トークンエンドポイントで、認可コードに対して発行する ID Token
- トークンエンドポイントで、オンラインの refresh token に対して発行し直す ID Token
- 認可エンドポイントと同意の画面で、インプリシットフローとハイブリッドフローが発行する ID Token

同じセッションから発行した ID Token には、どれも同じ `sid` が入ります。
`session-management` だけを有効にした OP と、ログアウトの機能のどれも有効にしない OP は、これまでと同じに `sid` を入れません。
CIBA とデバイス認可グラントの ID Token には、セッション ID が渡らないので入れません。

## 根拠

実装するのは、ログアウトの機能を有効にした OP が、ID Token を署名する 3 か所で `sid` を入れることです。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. OP が ID Token に `sid` を入れることになるのは、どういうときか
2. 同じセッションの ID Token のうち、どれに `sid` を入れるか
3. Session Management だけを有効にした OP が `sid` を入れる必要があるか

**なぜこの条文を引くか**：Back-Channel Logout 1.0 §2.1 は、OP がバックチャネルのログアウトの対応を discovery で示す値を定めています。
その中の `backchannel_logout_session_supported` の定義が、ID Token の `sid` に触れています。

> backchannel_logout_session_supported
>
> OPTIONAL.  Boolean value specifying whether the OP can pass a
> "sid" (session ID) Claim in the Logout Token to identify the RP
> session with the OP.  If supported, the "sid" Claim is also
> included in ID Tokens issued by the OP.  If omitted, the default
> value is "false".
>
> — OIDC Back-Channel Logout 1.0 §2.1

**この条文から決まること**：OP が logout token で `sid` を渡せること（この値が `true`）を示すなら、OP が発行する ID Token にも `sid` が入ります。
文は「入る」（is also included）と書いていて、MUST などの語は使っていません。
ただし、`true` を示しながら ID Token に `sid` を入れなければ、RP は logout token の `sid` を、手元の ID Token と照らせません。
この OP は logout token に `sid` をいつも入れ、この値を `true` にしたので、ID Token に `sid` を入れることになります。

**なぜこの条文を引くか**：Front-Channel Logout 1.0 §3 の `frontchannel_logout_session_supported` の定義にも、同じ文があります。
フロントチャネルの機能だけを有効にした OP でも同じになるかを確かめるために引きます。

> frontchannel_logout_session_supported
>
> OPTIONAL.  Boolean value specifying whether the OP can pass "iss"
> (issuer) and "sid" (session ID) query parameters to identify the
> RP session with the OP when the "frontchannel_logout_uri" is used.
> If supported, the "sid" Claim is also included in ID Tokens issued
> by the OP.  If omitted, the default value is "false".
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：iframe の URI に `iss` と `sid` を付けられること（この値が `true`）を示す OP も、ID Token に `sid` を入れます。
どちらの条文も、`sid` を入れる ID Token を「OP が発行する ID Token」と書いていて、フローやグラントで限っていません。

**なぜこの条文を引くか**：同じ Front-Channel Logout 1.0 §3 は、`sid` が何を示す値かを定めています。
どの ID Token に入れるかを考えるために、`sid` が示す相手を確かめます。

> sid
>
> OPTIONAL.  Session ID - String identifier for a Session.  This
> represents a Session of a User Agent or device for a logged-in
> End-User at an RP.  Different "sid" values are used to identify
> distinct sessions at an OP.  The "sid" value need only be unique
> in the context of a particular issuer.  Its contents are opaque to
> the RP.  Its syntax is the same as an OAuth 2.0 Client Identifier.
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：`sid` は、エンドユーザーがログインしている、ユーザーエージェントまたはデバイスのセッションを示します。
OP は異なるセッションに異なる `sid` を使います。
この OP では、ログアウトのエンドポイントが終えるのはブラウザのセッション（`session_id` の Cookie）なので、`sid` はブラウザのセッションを示す値にしました。
条文は「デバイス」のセッションも挙げているので、CIBA やデバイス認可グラントの ID Token に `sid` を入れないことは、この条文だけでは決まりません。
この OP の CIBA とデバイス認可グラントは、エンドユーザーがログインしたブラウザのセッション ID をグラントに引き継がないので、ID Token に入れる値がありません。
そのため、この 2 つを外しましたが、これは仕様が決めたことではなく、この OP の作りによる判断です。

**なぜこの条文を引くか**：同じセッションの ID Token のうちどれに `sid` を入れるかは、RP が `sid` を何と照らすかで決まります。
フロントチャネルのログアウトを受けた RP がすることは、Front-Channel Logout 1.0 §2 が書いています。

> The RP MAY verify that any "iss" and "sid" parameters match the "iss"
> and "sid" Claims in an ID Token issued for the current session or a
> recent session of this RP with the OP and ignore the logout request
> if they do not.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：RP は、受けた `sid` を、いまのセッションか最近のセッションで発行された ID Token の `sid` と照らしてよく（MAY）、合わなければログアウトの要求を無視してよいとされています。
RP が手元に持つ ID Token は、フローによって違います。
コードフローではトークンエンドポイントの ID Token、インプリシットフローでは認可エンドポイントの ID Token、ハイブリッドフローではその両方で、refresh token を使えば発行し直した ID Token も加わります。
どれと照らされてもログアウトが通るように、同じセッションから発行する ID Token には、どれにも同じ `sid` を入れます。

**なぜこの条文を引くか**：Session Management 1.0 は `sid` に触れていません。
Session Management だけを有効にした OP が `sid` を入れる必要があるかは、ID Token を定める OIDC Core 1.0 §2 で確かめます。

> ID Tokens MAY contain other Claims.  Any Claims used that are not
> understood MUST be ignored.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：ID Token は、§2 に並べたもののほかのクレームを含めてよく（MAY）、理解できないクレームは無視されなければなりません（MUST）。
そのため、Session Management だけを有効にした OP が `sid` を入れても、`sid` を知らない RP は無視します。
入れることは許されていますが、求められてはいません。
この OP の `session-management` の機能は、`sid` もクライアントの記録も使わないので、`session.identifiesSessions` を持ちません。
そのため、Session Management だけを有効にした OP の ID Token には、`sid` が入りません。
この機能が `sid` を使わないのは、問い 9 のケース [OP のブラウザ状態の置き場所](../../session-management/browser-state-cookie/) で人が選んだ案 A で、check_session_iframe に読ませるブラウザ状態の値を、`sid` と別の値にしたからです。

引いた条文を合わせて読むと、セッションの対応を示す OP が、ブラウザのセッションから発行する ID Token に `sid` を入れることに、選ぶ余地は残りません。
選ぶ余地が残るのは、値の作り方と、セッションに結び付かない ID Token の扱いです。
値の作り方と `offline_access` の refresh token の扱いは、別のケースで人が選びました。
CIBA とデバイス認可グラントの扱いは、上の「判断してほしいこと」で確かめてもらう点として残しました。
Session Management だけを有効にした OP に `sid` を入れないことは、条文が求めていないことに入れないだけなので、選ぶ余地の残るところではないと見立てました。

## 確かめ方

先頭の `tests` 欄に挙げた Hono のテストで確かめています。
Next.js の雛形の同じファイルにはテストが無く、2 つの木のファイルは同じ内容なので、Hono のテストが両方の内容を確かめます。
`identifiesSessionsOf()` を読むテストは、`vi.mock` で `features/feature.js` の `identifiesSessionsOf()` を差し替え、`identifiesSessions` を持つ機能がある一覧と無い一覧で判断させます。

- `issue-id-token.test.ts` の `sid`：認可コードのグラントと、オンラインの refresh token のグラントで、`sessionId` を持つ検証済みのリクエストから発行した ID Token に、同じセッション ID の `sessionIdClaimOf()` の値の `sid` が入ることを確かめます。機能が無い一覧では入らないことも確かめます。
- `issue-authorization-code.test.ts` の `Logged-in clients`：認可エンドポイントで `response_type=id_token token` のトランザクションをインプリシットフローのハンドラに渡し、レスポンスの ID Token に、セッションの `sid` が入ることを確かめます。機能が無い一覧では入らないことも確かめます。
- インプリシットフローとハイブリッドフローの `response-type.test.ts` と `tokens.test.ts` の `sid`：ハンドラと ID Token を作る関数が、渡された `sid` を ID Token に入れ、渡されなければ入れないことを確かめます。`tokens.test.ts` は、`id_token`、`id_token token`、`code id_token`、`code id_token token` のそれぞれで確かめます。
- インプリシットフローとハイブリッドフローの同意の画面のステップのテストの `Session identification`：同意の画面から発行する ID Token に、機能があるときだけ、セッションの `sid` が入ることを確かめます。ハイブリッドフローの認可コードには、同じセッション ID が保存されます（同じファイルの `should store the code for the session of the login step`）。
- `logged-in-clients.test.ts` の `idTokenSidOf`：機能があるときだけ `sid` を返すことを確かめます。
- 3 つの機能の `feature.test.ts`：`backchannel-logout` と `frontchannel-logout` が `session.identifiesSessions` を `true` にし、`session-management` は持たないことを確かめます。

OIDF Conformance Suite の 2 つの検査は、このリポジトリの実行では、サンプルの OP が答える 6 つの `response_type` のそれぞれで走ります（`tests/conformance/scripts/create-op-config.mjs` の `LOGOUT_RESPONSE_TYPES`）。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、どちらのモジュールも、6 つの `response_type` のどれでも PASSED になり、`sid` を照らす検査（`CheckIdTokenSidMatchesFrontChannelLogoutRequest`、`CheckIdTokenSidMatchesLogoutToken`）も通りました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。
Suite が照らすのは、最後に受け取った ID Token です。
コードフローとハイブリッドフローではトークンエンドポイントの ID Token、インプリシットフローでは認可エンドポイントの ID Token が照らされます。
ハイブリッドフローで認可エンドポイントが返す ID Token の `sid` は、上のハイブリッドフローのテストだけが確かめます。

- `oidcc-frontchannel-rp-initiated-logout`：認可のフローを終えた後に、ブラウザをログアウトのエンドポイントへ送ります。OP が RP の `frontchannel_logout_uri` を開いたら、その URI に `sid` パラメータがあり、ID Token の `sid` と同じであることを検査します（条件 `CheckIdTokenSidMatchesFrontChannelLogoutRequest`）。ID Token に `sid` が無ければ、この検査は通りません。
- `oidcc-backchannel-rp-initiated-logout`：同じ流れで、OP が RP の `backchannel_logout_uri` へ送った logout token を検査します。logout token に `sid` があれば、ID Token の `sid` と同じであることを検査します（条件 `CheckIdTokenSidMatchesLogoutToken`）。この OP は logout token にいつも `sid` を入れるので、ID Token に `sid` が無ければ、この検査は通りません。

ID Token に `sid` が入ることで、別の計画の検査の結果も変わります。
`samples/hono-cloudflare` は 2 つの機能を有効にして生成しているので、そのサンプルで走らせる FAPI 2.0 の計画の `fapi2-security-profile-final-test-claims-parameter-identity-claims` は、Suite の知らないクレームとして `sid` を挙げ、WARNING で終わります。
tests/conformance は、これを予期した WARNING として扱います（`tests/conformance/README.md` の「ID Token の `sid`」）。
そう扱うと決めたのは、[CLI で選べるログアウトの機能を分ける](../../cli-features/) です。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
