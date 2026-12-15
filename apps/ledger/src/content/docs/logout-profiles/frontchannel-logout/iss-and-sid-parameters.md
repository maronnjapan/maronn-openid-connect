---
title: "iframe の URI に付ける iss と sid"
description: フロントチャネルのログアウトで RP のログアウトの URI を iframe に開くときに、OP が iss と sid のクエリパラメーターを付けるか、どのクライアントに付けるかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Front-Channel Logout 1.0 §2
focus: [ frontchannel ]
tests:
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should add iss and sid and keep the registered query for a client that %s'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should return the logout URIs of the clients of the ended session, with iss and sid'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logout endpoint with a page that opens the logout URI of the client of the session with iss and sid'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logged-out page with the iframe when the logout has no redirect target'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should add both iss and sid and keep the registered query'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should add both iss and sid and keep the registered query'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should return the registered URI unchanged without iss and sid'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should return the registered URI unchanged without iss and sid'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should refuse to add only one of iss and sid'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › buildFrontChannelLogoutUri › iss and sid › should refuse to add only one of iss and sid'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should add iss and sid and keep the registered query for a client that %s'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should return the logout URIs of the clients of the ended session, with iss and sid'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

RP のログアウトの URI を iframe に開くときに、`iss` と `sid` のクエリパラメーターを付けるかを決めたページです。
仕様は、付けるかどうかを OP に任せ、付けるなら両方を付けることを求めています。
3 つの案を比べ、人が選んだ案 A のとおりに実装しました。
選んだ案は、親の実装方針 [フロントチャネルでログアウトを知らせる](../) の `frontchannelLogoutUrisOf()` が `buildFrontChannelLogoutUri()` に渡す値と、ケース [フロントチャネルの discovery の値](../frontchannel-discovery/) が決める `frontchannel_logout_session_supported` の値になっています。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 8 として尋ね、人が案 A を選びました。
`frontchannel_logout_session_required` の値によらず、どのクライアントの URI にも `iss` と `sid` の両方を付ける案で、そのとおりに実装しました。
会話で示したのは案 A で、案 B と案 C は、比べるためにこの記録で足した案です。
このケースで、人に判断してほしいことは残っていません。

実装を読むときは、次の点を確かめられます。

- `frontchannel_logout_session_required` は、動的クライアント登録で受け付けて登録の応答で返しますが、OP の振る舞いには使いません。
- 付ける `sid` が、同じセッションで発行した ID Token の `sid` と同じ値であること。`offline_access` の refresh token で出し直す ID Token には `sid` が入らないことは、[offline の refresh token で出す ID Token の sid](../../session-id/offline-refresh-sid/) で人が選びました。

## いま見ているところ

図の「RP の frontchannel_logout_uri を iframe で開く」の箱の中の、iframe の `src` にする URI を組み立てるところです。
親の実装方針の「セッションを終えたときに、iframe で開く URI を返す」で示した `frontchannelLogoutUrisOf()` から出てきた検討です。
この関数は、セッションにログインしたクライアントの `frontchannel_logout_uri` を読み、同じ機能の `logout-uri.ts` の `buildFrontChannelLogoutUri()` で、iframe で開く URI にします。
`buildFrontChannelLogoutUri()` は、`issuer` と `sessionId` を渡せば、登録されたクエリを残したまま `iss` と `sid` を足します。
どちらも渡さなければ登録された URI をそのまま返し、片方だけを渡すと `TypeError` を投げます。
`frontchannelLogoutUrisOf()` は、`issuer` に設定の `issuer` を、`sessionId` に base の `endBrowserSession()` が渡す `sid` を、いつも渡します。

どのクライアントの URI を、どの画面で、いつ開くかは、[ログアウトの画面で、RP のログアウトの URI を iframe で開く](../logout-iframes/) が決めます。
`sid` の値の作り方は、問い 4 のケース [sid の作り方](../../session-id/sid-derivation/) が決めます。
`frontchannel_logout_session_required` をクライアントのどこに持つかは、問い 3 のケース [ログアウトのメタデータの置き場所](../../logout-client-metadata/client-metadata-location/) が決めます。

## したこと

人が選んだ案 A を、次のとおり実装しました。

iframe で開く URI には、クライアントが `frontchannel_logout_session_required` を登録したかどうかによらず、いつも `iss` と `sid` の両方を付けます。

- `iss` は、OP の Issuer Identifier（設定の `issuer`）です。ID Token の `iss` と同じ値です。
- `sid` は、終えたセッションのセッション ID から、base の `endBrowserSession()` が `sessionIdClaimOf()` で計算し、`session.ended` に渡した値です。同じセッションで発行した ID Token の `sid` と同じ値になります。
- 登録された URI にクエリがあれば、それを残したまま、後ろに `iss` と `sid` を足します。値は `URL` の `searchParams` でエンコードします。

`frontchannel_logout_session_required` は、動的クライアント登録で受け付けて登録しますが（[ログアウトのメタデータをクライアントに持たせる](../../logout-client-metadata/)）、OP の振る舞いには使いません。
設定やデータベースで登録するクライアントの `frontchannelLogoutSessionRequired` も、どの処理も読みません。
ディスカバリの `frontchannel_logout_session_supported` は `true` です。

## 根拠

実装するのは、iframe で開く URI に、`iss` と `sid` を付けることです。
これを決めるには、次の 4 つを仕様で確かめる必要がありました。

1. `iss` と `sid` を付けることを、仕様が求めているか
2. 付けるとき、それぞれにどの値を入れるか
3. 登録された URI のクエリをどう扱うか
4. クライアントの `frontchannel_logout_session_required` が、付けるかどうかを縛るか

**なぜこの条文を引くか**：`iss` と `sid` は、RP の側の振る舞いを書いた §2 の、OP が iframe にログアウトの URI を描くことを書いた段落の後で定められています。
付けるかどうかを、どの強さで書いているかを確かめるために引きます。

> The OP MAY add these query parameters when rendering the logout URI,
> and if either is included, both MUST be:
>
> iss
>
> Issuer Identifier for the OP issuing the front-channel logout
> request.
>
> sid
>
> Identifier for the Session.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：OP は、ログアウトの URI を描くときに、`iss` と `sid` を足してもよく（MAY）、どちらかを足すなら、両方を足さなければなりません（MUST）。
足すかどうかに選ぶ余地があり、片方だけを足すことはできません。
`iss` は、フロントチャネルのログアウトを求める OP の Issuer Identifier で、`sid` はセッションの識別子です。

**なぜこの条文を引くか**：足すと RP が何に使えるかは、同じ §2 の、動的クライアント登録のメタデータ `frontchannel_logout_uri` の説明が書いています。
足すかどうかを比べるために引きます。

> An "iss" (issuer) query parameter and a "sid" (session ID) query
> parameter MAY be included by the OP to enable the RP to validate
> the request and to determine which of the potentially multiple
> sessions is to be logged out; if either is included, both MUST be.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：`iss` と `sid` は、RP がリクエストを確かめるためと、RP の持つ複数のセッションのどれをログアウトさせるかを決めるために使えます。
付けなければ、RP は、どのセッションのログアウトかを URI から知れません。
ここでも、付けるかどうかは MAY で、付けるなら両方です。

**なぜこの条文を引くか**：付けるときに、`sid` に入れる値が ID Token の `sid` と同じでなければならないかを確かめます。
同じ §2 が、RP の確かめ方を書いています。

> The RP MAY verify that any "iss" and "sid" parameters match the "iss"
> and "sid" Claims in an ID Token issued for the current session or a
> recent session of this RP with the OP and ignore the logout request
> if they do not.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：RP は、`iss` と `sid` を、そのセッションで受け取った ID Token の `iss` と `sid` の Claim と比べ、一致しなければログアウトの要求を無視してよいとされています。
そのため、付けるなら、`iss` には ID Token と同じ Issuer Identifier を、`sid` には同じセッションの ID Token と同じ値を入れます。
`frontchannelLogoutUrisOf()` が使う `sid` は、`endBrowserSession()` が `sessionIdClaimOf()` で計算した値で、ID Token に `sid` を入れる場所も、同じ関数を同じセッション ID で呼びます。

**なぜこの条文を引くか**：登録された URI にクエリがあるときに、`iss` と `sid` をどう足すかを確かめます。
ログアウトの URI の形を定める、§2 の段落にあります。

> The logout URI MAY include an
> "application/x-www-form-urlencoded" formatted query component, per
> Section 3.4 of [RFC3986], which MUST be retained when adding
> additional query parameters.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：ログアウトの URI はクエリを持ってよく（MAY）、OP がパラメータを足すときにも、そのクエリを残さなければなりません（MUST）。
`buildFrontChannelLogoutUri()` は、登録された URI を `URL` として読み、クエリを残したまま `iss` と `sid` を後ろに足します。
ここには選ぶ余地がありません。

**なぜこの条文を引くか**：最後に、クライアントが登録する `frontchannel_logout_session_required` が、OP が付けるかどうかを縛るかを確かめます。
このメタデータも、§2 で定められています。

> frontchannel_logout_session_required
>
> OPTIONAL. Boolean value specifying whether the RP requires that
> "iss" (issuer) and "sid" (session ID) query parameters be included
> to identify the RP session with the OP when the
> "frontchannel_logout_uri" is used. If omitted, the default value
> is "false".
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：`frontchannel_logout_session_required` は、RP が `iss` と `sid` を求めるかを表す真偽値で、省略すると `false` です。
`true` を登録した RP には、付ける必要があります。
`false` の RP や、登録しなかった RP に付けてはならないとは書かれていません。
そのため、`true` の RP にだけ付けるか、どの RP にも付けるかに、選ぶ余地があります。

引いた条文を合わせて読むと、付けるなら両方を付けること、`iss` と `sid` を ID Token と同じ値にすること、登録されたクエリを残すことは、決まっています。
付けるかどうかと、`frontchannel_logout_session_required` が `false` のクライアントにも付けるかは、OP が選べます。
付けない案では、OP が `iss` と `sid` を渡せないので、ディスカバリの `frontchannel_logout_session_supported` を `true` にできません。
その値は、[フロントチャネルの discovery の値](../frontchannel-discovery/) で条文を引いています。

## 比べた案

- **案 A（推奨）**：`frontchannel_logout_session_required` の値によらず、どのクライアントにも `iss` と `sid` を付ける。RP は、登録の値にかかわらず、どのセッションのログアウトかを URI から知れる。OP は `frontchannel_logout_session_required` を読まずに済み、読む関数も要らない。`frontchannel_logout_session_supported` を `true` にでき、Front-Channel OP の認定の検査（ディスカバリの検査と、ログアウトの要求の `iss` と `sid` の検査）に通る。その代わり、`iss` と `sid` を求めなかった RP にも、この 2 つのパラメータが届く。届く `sid` は、同じ RP が ID Token で受け取っている値と同じである。
- **案 B**：`frontchannel_logout_session_required` を `true` で登録したクライアントにだけ付け、ほかのクライアントでは登録された URI をそのまま開く。RP が求めた形のとおりに開ける。認定の計画のクライアントは `true` を登録するので（手元の計画が設定する静的なクライアントも、Suite が動的に登録するクライアントも）、認定の検査にも通る。その代わり、OP は `frontchannel_logout_session_required` を読む関数を足すことになる。登録しなかった RP は、どのセッションのログアウトかを URI から知れない。
- **案 C**：`iss` と `sid` を付けず、ディスカバリの `frontchannel_logout_session_supported` を `false` にする（または載せない）。OP は URI に `sid` を入れずに済む。その代わり、RP はどのセッションのログアウトかを知れず、`frontchannel_logout_session_required` を `true` で登録した RP の求めにも応えられない。認定の計画は、`frontchannel_logout_session_supported` が `true` であることと、ログアウトの要求に `iss` と `sid` があることを FAILURE で検査するので、Front-Channel OP の認定を取れない。

## 確かめ方

先頭の `tests` 欄に挙げたテストで確かめています。

- `frontchannel-logout/logout-uris.test.ts` の `frontchannelLogoutUrisOf`：`frontchannel_logout_session_required` を `true` で登録したクライアント、`false` で登録したクライアント、登録しなかったクライアントのどれにも、登録されたクエリ（`tenant=a`）を残したまま、`iss` に設定の `issuer` を、`sid` に渡した `sid` を足すことを確かめます。Hono と Next.js の両方にあります。
- `frontchannel-logout/feature.test.ts` の `frontchannelLogout`：`session.ended` のフックが、`endBrowserSession()` と同じ形の入力から、`iss` と `sid` を足した URI を返すことを確かめます（Hono と Next.js）。Hono では、ログアウトのエンドポイントにリクエストを送り、画面の iframe の URI の `sid` が、そのセッションのセッション ID から `sessionIdClaimOf()` で計算した値（同じセッションの ID Token の `sid`）と同じであることも確かめます。
- `frontchannel-logout/logout-uri.test.ts` の `buildFrontChannelLogoutUri`：`iss` と `sid` を渡すと登録されたクエリを残したまま両方を足すこと、どちらも渡さないと登録された URI をそのまま返すこと、片方だけを渡すと `TypeError` を投げることを確かめます。Hono と Next.js の両方にあります。

この記録を書くときに、これらのテストを走らせ、通ることを確かめました。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-frontchannel-rp-initiated-logout`：Suite が受けたフロントチャネルのログアウトの要求に、`iss` があり、ディスカバリの `issuer` と同じであること（FAILURE）と、`sid` があり、ログインで受け取った ID Token の `sid` と同じであること（FAILURE）を確かめます。クエリに `iss` と `sid` のほかのパラメータがないことも確かめます（WARNING）。Suite が登録する `frontchannel_logout_uri` はクエリを持たないので、登録されたクエリを残すことは、このモジュールでは確かめられません。

2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
`iss` と `sid` の検査（`ValidateFrontchannelLogoutIss`、`CheckIdTokenSidMatchesFrontChannelLogoutRequest`）も、どの `response_type` でも通りました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 8 の、frontchannel_logout_session_required の値によらず iss と sid を常に付ける案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`buildFrontChannelLogoutUri()` を `packages/experimental` から同じ機能の `logout-uri.ts` へ移したので、その場所と、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
