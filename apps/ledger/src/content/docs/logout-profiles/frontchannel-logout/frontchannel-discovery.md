---
title: "フロントチャネルの discovery の値"
description: frontchannel-logout の機能を有効にした OP が、ディスカバリの文書の frontchannel_logout_supported、frontchannel_logout_session_supported、claims_supported に何を載せるかを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Discovery 1.0 §3
focus: [ discovery ]
tests:
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should advertise front-channel logout with iss and sid, and add sid to the claims of the provider'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should be the frontchannel-logout feature, with discovery and the session hooks only'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should advertise front-channel logout with iss and sid, and add sid to the claims of the provider'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should answer the metadata of the provider and its enabled features on the configured issuer'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › Supported values › should merge the claims the features advertise after those of the provider'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › discoveryOf › should merge an array member into the advertised array, each value once in order'
conformance:
  - oidcc-frontchannel-logout-discovery-endpoint-verification
prs: [320]
---

## このページを読む目的

フロントチャネルのログアウトの機能を有効にした OP が、ディスカバリの文書に何を載せるかを、仕様の条文から辿るためのページです。
載せるのは、`frontchannel_logout_supported`、`frontchannel_logout_session_supported`、`claims_supported` の `sid` の 3 つです。
このケースは、[フロントチャネルでログアウトを知らせる](../) の 3 つのケースの最後です。
読んだ後は、通知を送る代わりに RP が尋ねる iframe を出す次の実装方針、[check_session_iframe と session_state を出す](../../session-management/) へ進んでください。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装しました。
人の確認はまだです。
次の点を確かめてください。

- 機能を有効にした OP が、`frontchannel_logout_supported` を `true` で載せることでよいか。
- `frontchannel_logout_session_supported` を `true` で載せることでよいか。値は、問い 8 のケース [iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) で人が選んだ案 A のとおり、OP がどのクライアントの URI にも `iss` と `sid` を付けることに合わせました。
- `claims_supported` に `sid` を足すことでよいか。OIDC Discovery 1.0 は `claims_supported` を載せることを勧めていて、この OP はすでに載せているので、ID Token に入れる `sid` も並べました。
- 機能を有効にしない OP では、どの値も載せず、文書を今のままにすることでよいか。
- これらについて、仕様が決めていて選ぶ余地がない、という見立てでよいか。

`frontchannel_logout_session_supported` を `true` にした OP の ID Token のうち、`sid` が入るのは、ブラウザのセッション ID を受け取る ID Token だけです。
認可コード、オンラインの refresh token、インプリシットフローとハイブリッドフローで発行する ID Token には入ります。
CIBA、デバイス認可グラント、`offline_access` の refresh token で出し直す ID Token には入りません。
条文は「If supported, the "sid" Claim is also included in ID Tokens issued by the OP」と ID Token を限っていないので、この読み方でよいかも確かめてください。
どの ID Token に `sid` を入れるかは、[ID Token に sid を入れる](../../session-id/sid-in-id-token/) と [offline の refresh token で出す ID Token の sid](../../session-id/offline-refresh-sid/) が決めているので、そちらで確かめてください。

## いま見ているところ

図の「ディスカバリで、ログアウトの方式を知らせる」の箱のうち、フロントチャネルのログアウトの項目です。
親の実装方針の「機能の定義を置いた」で示した、`frontchannel-logout` の `feature.ts` の `discovery` から出てきた検討です。
ディスカバリのステップ `buildDiscoveryMetadata()` は、有効な機能の `discovery` を機能の順に呼び（`discoveryOf()`）、返った項目を OP のメタデータに重ねます。
配列の項目（`claims_supported`）は、重複を除いてつなぎ、ほかの項目は機能の値で置き換えます。
バックチャネルの機能も `claims_supported` に `sid` を足しますが、`discoveryOf()` が重複を除くので、`sid` は一つだけ並びます。

ほかのログアウトの方式の項目は、それぞれの実装方針が決めます。
`end_session_endpoint` は、いまの `rp-initiated-logout` の機能が載せています。
`backchannel_logout_supported` などは、ケース [バックチャネルの discovery の値](../../backchannel-logout/backchannel-discovery/) が決めます。
`check_session_iframe` は、実装方針 [check_session_iframe と session_state を出す](../../session-management/) が決めます。

## したこと

`frontchannel-logout` の機能を有効にした OP は、ディスカバリの文書に次の値を載せるようになりました。

- `frontchannel_logout_supported`：`true`
- `frontchannel_logout_session_supported`：`true`
- `claims_supported`：OP がもともと載せる claim に、`sid` を足します。

機能を有効にしない OP には、機能のディレクトリが生成されないので、どの値も載りません。
その OP は、仕様の既定値の `false` のとおり、フロントチャネルのログアウトに対応しないと読まれます。
RFC 8414 のメタデータのエンドポイント（`oauth-authorization-server-metadata` の機能）も、同じ `buildDiscoveryMetadata()` で文書を組み立てるので、同じ値が載ります。

`frontchannel_logout_session_supported` を `true` にできるのは、2 つの実装がそろうからです。
1 つは、この機能が `session.identifiesSessions` を `true` にし、[ID Token に sid を入れる](../../session-id/) の実装で、ブラウザのセッション ID を受け取る ID Token に `sid` が入ることです。
もう 1 つは、[iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) で人が選んだ案 A のとおり、OP がどのクライアントのログアウトの URI にも `iss` と `sid` を付けることです。

## 根拠

実装したのは、`frontchannel-logout` の機能の `discovery` が返す項目です。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. フロントチャネルのログアウトに対応することを、どの項目で知らせるか
2. `iss` と `sid` を付けることを、どの項目で知らせるか
3. ID Token に `sid` を入れることを、`claims_supported` に載せるか

**なぜこの条文を引くか**：OP の側の振る舞いを書いた Front-Channel Logout 1.0 の §3 が、ディスカバリのメタデータを定めています。
対応を知らせる項目の名前と値を確かめるために引きます。

> If the OP supports OpenID Connect Discovery 1.0 [OpenID.Discovery],
> it uses this metadata value to advertise its support for HTTP-based
> logout:
>
> frontchannel_logout_supported
>
> OPTIONAL. Boolean value specifying whether the OP supports HTTP-based
> logout, with "true" indicating support. If omitted, the default value
> is "false".
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：ディスカバリに対応する OP は、`frontchannel_logout_supported` で、フロントチャネルのログアウト（仕様は HTTP-based logout と呼びます）に対応することを知らせます。
`true` が対応することを表し、省略すると `false` と読まれます。
この OP はディスカバリに対応しているので、機能を有効にしたときは `true` を載せます。
載せなければ、対応していないと読まれるので、ここに選ぶ余地はありません。

**なぜこの条文を引くか**：同じ §3 は、続けて、`iss` と `sid` を渡せることを知らせる項目を定めています。
載せるかどうかの強さと、値の意味を確かめるために引きます。

> It SHOULD also register this related metadata value:
>
> frontchannel_logout_session_supported
>
> OPTIONAL. Boolean value specifying whether the OP can pass "iss"
> (issuer) and "sid" (session ID) query parameters to identify the
> RP session with the OP when the "frontchannel_logout_uri" is used.
> If supported, the "sid" Claim is also included in ID Tokens issued
> by the OP. If omitted, the default value is "false".
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：OP は、`frontchannel_logout_session_supported` も載せるべきです（SHOULD）。
値は、OP が `iss` と `sid` を渡せるかを表し、`true` なら、OP が発行する ID Token にも `sid` が入ります。
載せないと、省略したときの既定値の `false` と読まれ、OP が `iss` と `sid` を付けていても RP に伝わらないので、載せます。
値は問い 8 の答えで決まりました。
人が選んだ案 A では、OP がどのクライアントの URI にも `iss` と `sid` を付けるので、`true` にしました。
`true` にするときは、ID Token に `sid` が入っている必要があります。
この機能は `session.identifiesSessions` を `true` にするので、実装方針 [ID Token に sid を入れる](../../session-id/) の実装が、ブラウザのセッション ID を受け取る ID Token に `sid` を入れます。

**なぜこの条文を引くか**：ID Token に `sid` を入れるなら、OP のメタデータの `claims_supported` にも並べるかを確かめます。
`claims_supported` は、OIDC Discovery 1.0 の §3 が定めています。

> claims_supported
>
> RECOMMENDED. JSON array containing a list of the Claim Names of
> the Claims that the OpenID Provider MAY be able to supply values
> for. Note that for privacy or other reasons, this might not be an
> exhaustive list.
>
> — OIDC Discovery 1.0 §3

**この条文から決まること**：`claims_supported` は、OP が値を出せる Claim の名前の一覧で、載せることが勧められています（RECOMMENDED）。
一覧はすべてを並べなくてもよいとされているので、`sid` を並べなくても仕様には反しません。
この OP はすでに `claims_supported` を載せ、ID Token のプロトコルの Claim（`auth_time`、`nonce`、`at_hash` など）も並べているので、ID Token に入れる `sid` も並べます。
ハイブリッドフローの機能も、`c_hash` を同じように自分の `discovery` で足しています。

引いた条文を合わせて読むと、`frontchannel_logout_supported` を `true` で載せることは、仕様が決めていて選ぶ余地がありません。
`frontchannel_logout_session_supported` は SHOULD で、`claims_supported` はすべてを並べなくてよい一覧です。
どちらも、載せないと OP の振る舞いが RP に伝わらなくなるだけで、載せて失うものがないので、選ぶ余地はないと見立てました。
`frontchannel_logout_session_supported` の値は、問い 8 で選ばれた案 A に従って `true` にしました。

## 確かめ方

先頭の `tests` 欄に挙げたテストで確かめています。

- `frontchannel-logout/feature.test.ts` の `frontchannelLogout`：`claims_supported: ['sub', 'iss']` を載せる OP に機能を重ねると、`discoveryOf()` が `frontchannel_logout_supported: true`、`frontchannel_logout_session_supported: true` を返し、`claims_supported` がもとの claim を残したまま `['sub', 'iss', 'sid']` になることを確かめます（Hono と Next.js）。Hono では、機能の `session.identifiesSessions` が `true` で、`identifiesSessionsOf()` が `true` を返すことと、機能がディスカバリと `session` のフックのほかに何も持たないことも確かめます。
- `endpoints/discovery/pipeline.test.ts` の `discoveryApp`：apps/hono の、機能を有効にした OP のディスカバリの文書全体を比べ、2 つの値が `true` で載り、`claims_supported` の `sid` が一つだけ載ることを確かめます。この OP では、`backchannel-logout` の機能も `sid` を足します。
- `endpoints/discovery/steps/build-metadata.test.ts` の `buildDiscoveryMetadata`：機能が足す claim が、OP の claim の後に機能の順で並び、最後が `c_hash` と `sid` になることを確かめます。
- `features/feature.test.ts` の `discoveryOf`：機能が足す配列の値を、もとの配列に重複なくつなぐことを確かめます。

機能を有効にしない OP に値が載らないことは、機能のディレクトリと `features/enabled.ts` の行が生成されないことで決まります。
この機能に限って、それを確かめるテストはありません。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-frontchannel-logout-discovery-endpoint-verification`：ディスカバリの文書が 200 と JSON で返ること、すべてのエンドポイントが https であることを確かめた後、`frontchannel_logout_supported` と `frontchannel_logout_session_supported` が真偽値の `true` であること（どちらも FAILURE。省略すると既定値の `false` として落ちます）と、`end_session_endpoint` が https の URI であることを確かめます。モジュールのコメントは、仕様では任意の `frontchannel_logout_session_supported` を、認定では求めると書いています。`claims_supported` の `sid` は確かめません。

2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
