---
title: "ID Token に sid を入れる"
description: ログアウトの機能のどれかを有効にした OP が、ブラウザのセッションから発行する ID Token に sid を入れるかと、どの ID Token に入れるかを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - OIDC Back-Channel Logout 1.0 §2.1
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC Core 1.0 §2
focus: [idtoken]
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
---

## このページを読む目的

ログアウトの機能を有効にした OP が、どの ID Token に `sid` を入れるかと、その根拠の条文を確かめるためのページです。
OP が discovery でセッションの対応を示すと、その OP が発行する ID Token にも `sid` が入ると、仕様は書いています。
そのため、入れること自体には選ぶ余地がないと見立てました。
値の作り方は次のケース [sid の作り方](../sid-derivation/) で、`offline_access` の refresh token の扱いは [offline の refresh token で出す ID Token の sid](../offline-refresh-sid/) で、2026-12-15 に人が選びました。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装します。
次の点を確かめてください。

- discovery でセッションの対応を示す OP は、ブラウザのセッションから発行するすべての ID Token に `sid` を入れる、という読み方でよいか。
- Session Management だけを有効にした OP でも `sid` を入れることでよいか。Session Management 1.0 は `sid` に触れていませんが、ID Token にほかのクレームを入れることは認められています。`session-management` の機能を足すかは問い 9 の答えで決まり、人が Session Management を実装しない案 C を選べば、この点は無くなります。
- CIBA とデバイス認可グラントの ID Token に `sid` を入れない計画でよいか。下の「根拠」に書いたとおり、条文は ID Token を限っていないので、ここには選ぶ余地があるかもしれません。この点は 2026-12-15 の問いに含めていないので、選ぶ必要があると考えるなら返してください。そのときは、このケースから分けて、選ぶ必要があるケースにします。

## いま見ているところ

図の「ID Token を発行する」の箱です。
親の実装方針 [ID Token に sid を入れる](../) の「ID Token を署名する 3 か所で sid を入れる」で示した、`identifiesSessionsOf(features)` が `true` で、かつセッション ID が分かるときに `idTokenPayload.sid` を足すコードから出てきた検討です。
このコードは、トークンエンドポイントの `issue-id-token` ステップ、インプリシットフローの `issueImplicitTokens()`、ハイブリッドフローの `issueHybridIdToken()` の 3 か所に置きます。
このケースは、その条件のうち、どの ID Token に `sid` を入れるかを決めます。

`sid` の値をどう作るかは [sid の作り方](../sid-derivation/) が、`offline_access` の refresh token で出し直す ID Token に入れるかは [offline の refresh token で出す ID Token の sid](../offline-refresh-sid/) が決めます。
discovery の `backchannel_logout_session_supported` と `frontchannel_logout_session_supported` の値は、[バックチャネルの discovery の値](../../backchannel-logout/backchannel-discovery/) と [フロントチャネルの discovery の値](../../frontchannel-logout/frontchannel-discovery/) が決めます。
設計では、どちらも `true` にします。

## したこと

まだ実装を終えていません。
次のことを実装します。

`session-management`、`frontchannel-logout`、`backchannel-logout` のどれかを有効にした OP は、ブラウザのセッション ID を受け取る次の ID Token に、`sid` クレームを入れます。
`session-management` の機能は、問い 9 の答えを待ってから足します。

- トークンエンドポイントで、認可コードに対して発行する ID Token
- トークンエンドポイントで、オンラインの refresh token に対して発行し直す ID Token
- 認可エンドポイントと同意の画面で、インプリシットフローとハイブリッドフローが発行する ID Token

同じセッションから発行した ID Token には、どれも同じ `sid` が入ります。
3 つの機能のどれも有効にしない OP は、いまと同じに `sid` を入れません。
CIBA とデバイス認可グラントの ID Token には、セッション ID が渡らないので入れません。

## 根拠

実装するのは、ログアウトの機能を有効にした OP が、ID Token を署名する 3 か所で `sid` を入れることです。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. OP が ID Token に `sid` を入れることになるのは、どういうときか
2. 同じセッションの ID Token のうち、どれに `sid` を入れるか
3. Session Management だけを有効にした OP が `sid` を入れてよいか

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
設計では logout token に `sid` をいつも入れ、この値を `true` にするので、ID Token に `sid` を入れることになります。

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
この OP では、ログアウトのエンドポイントが終えるのはブラウザのセッション（`session_id` の Cookie）なので、`sid` はブラウザのセッションを示す値にします。
条文は「デバイス」のセッションも挙げているので、CIBA やデバイス認可グラントの ID Token に `sid` を入れないことは、この条文だけでは決まりません。
この OP の CIBA とデバイス認可グラントは、エンドユーザーがログインしたブラウザのセッション ID をグラントに引き継がないので、ID Token に入れる値がありません。
そのため、この 2 つを外す計画にしましたが、これは仕様が決めたことではなく、この OP の作りによる判断です。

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
Session Management だけを有効にした OP が `sid` を入れてよいかは、ID Token を定める OIDC Core 1.0 §2 で確かめます。

> ID Tokens MAY contain other Claims.  Any Claims used that are not
> understood MUST be ignored.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：ID Token は、§2 に並べたもののほかのクレームを含めてよく（MAY）、理解できないクレームは無視されなければなりません（MUST）。
そのため、Session Management だけを有効にした OP が `sid` を入れても、`sid` を知らない RP は無視します。
入れることは許されていますが、求められてはいません。
この OP では、[CLI で選べるログアウトの機能を分ける](../../cli-features/) が 3 つの機能の切り替えを `identifiesSessionsOf()` の一つにまとめたので、Session Management だけを有効にしても `sid` を入れます。

引いた条文を合わせて読むと、セッションの対応を示す OP が、ブラウザのセッションから発行する ID Token に `sid` を入れることに、選ぶ余地は残りません。
選ぶ余地が残るのは、値の作り方と、セッションに結び付かない ID Token の扱いです。
値の作り方と `offline_access` の refresh token の扱いは、別のケースで人が選びました。
CIBA とデバイス認可グラントの扱いは、上の「判断してほしいこと」で確かめてもらう点として残しました。

## 確かめ方

次のテストを書きます。
どのテストも、`identifiesSessions` を持つ機能を足した一覧を、`vi.mock` で `features/enabled.js` に差し替えて確かめます。

- `apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts`：認可コードのグラントで、`sessionId` を持つ検証済みのリクエストから発行した ID Token に、`sessionIdClaimOf()` が同じセッション ID から返す値の `sid` が入ることを確かめます。オンラインの refresh token のグラントでも、同じ値が入ることを確かめます。
- `apps/hono/src/oidc-provider/features/implicit-flow/tokens.test.ts`：`id_token` と `id_token token` で、`sessionId` を持つセッションから発行した ID Token に `sid` が入ることを確かめます。
- `apps/hono/src/oidc-provider/features/hybrid-flow/tokens.test.ts`：`code id_token` と `code id_token token` で、認可エンドポイントの ID Token の `sid` が、保存した認可コードの `sessionId` から計算した値と同じになることを確かめます。トークンエンドポイントは、その認可コードの `sessionId` から `sid` を計算するので、2 つの ID Token の値が揃います。
- 3 つのファイルで、`identifiesSessions` を持つ機能が無い一覧のときに、`sid` が入らないことも確かめます。

OIDF Conformance Suite の 2 つの検査は、このリポジトリの実行では、サンプルの OP が答える 6 つの `response_type` のそれぞれで走ります（`tests/conformance/scripts/create-op-config.mjs` の `LOGOUT_RESPONSE_TYPES`）。
Suite が照らすのは、最後に受け取った ID Token です。
コードフローとハイブリッドフローではトークンエンドポイントの ID Token、インプリシットフローでは認可エンドポイントの ID Token が照らされます。
ハイブリッドフローで認可エンドポイントが返す ID Token の `sid` は、上のハイブリッドフローのテストだけが確かめます。

- `oidcc-frontchannel-rp-initiated-logout`：認可のフローを終えた後に、ブラウザをログアウトのエンドポイントへ送ります。OP が RP の `frontchannel_logout_uri` を開いたら、その URI に `sid` パラメータがあり、ID Token の `sid` と同じであることを検査します（条件 `CheckIdTokenSidMatchesFrontChannelLogoutRequest`）。ID Token に `sid` が無ければ、この検査は通りません。
- `oidcc-backchannel-rp-initiated-logout`：同じ流れで、OP が RP の `backchannel_logout_uri` へ送った logout token を検査します。logout token に `sid` があれば、ID Token の `sid` と同じであることを検査します（条件 `CheckIdTokenSidMatchesLogoutToken`）。設計では logout token にいつも `sid` を入れるので、ID Token に `sid` が無ければ、この検査は通りません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、記録を足した。
