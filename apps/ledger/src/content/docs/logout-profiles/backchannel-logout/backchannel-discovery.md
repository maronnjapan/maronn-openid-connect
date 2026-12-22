---
title: "バックチャネルの discovery の値"
description: backchannel-logout の機能を有効にした OP が、ディスカバリの文書で、バックチャネルのログアウトに対応することと sid を渡せることを、どの値で知らせるかを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Back-Channel Logout 1.0 §2.1
  - OIDC Discovery 1.0 §3
focus: [ discovery ]
tests:
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should advertise back-channel logout with sid, and add sid to the claims of the provider'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should be the backchannel-logout feature, with discovery and the session hooks only'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should answer the metadata of the provider and its enabled features on the configured issuer'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › discoveryOf › should merge an array member into the advertised array, each value once in order'
conformance:
  - oidcc-backchannel-logout-discovery-endpoint-verification
prs: [320]
---

## このページを読む目的

`backchannel-logout` の機能を有効にした OP が、ディスカバリの文書（`/.well-known/openid-configuration`）に何を載せるかを、仕様の条文から辿るためのページです。
RP は、ここで載せる値を読んで、この OP がバックチャネルでログアウトを知らせることと、ログアウトトークンと ID Token に `sid` が入ることを知ります。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装しました。
次の点を確かめてください。

- 機能を有効にした OP が、`backchannel_logout_supported` と `backchannel_logout_session_supported` を、どちらも `true` で載せることでよいか。
- `claims_supported` に `sid` を足すことでよいか。
- 機能を有効にしない OP では、どの値も載せず、文書を今のままにすることでよいか。
- これらについて、仕様が決めていて選ぶ余地がない、という見立てでよいか。

`backchannel_logout_session_supported` を `true` にした OP の ID Token のうち、`sid` が入るのは、ブラウザのセッションから発行する ID Token だけです。
CIBA、デバイス認可グラント、`offline_access` の refresh token で出し直す ID Token には入りません。
どの ID Token に `sid` を入れるかは、[ID Token に sid を入れる](../../session-id/sid-in-id-token/) と [offline の refresh token で出す ID Token の sid](../../session-id/offline-refresh-sid/) が決めているので、そちらで確かめてください。

## いま見ているところ

図の「ディスカバリで、ログアウトの方式を知らせる」の箱です。
[親の実装方針](../) の「機能の定義を置いた」で示す、`backchannel-logout` の `feature.ts` の `discovery` から出てきた検討です。
ディスカバリのエンドポイントは、有効な機能の `discovery` が返す項目を、`discoveryOf()` で OP の項目に重ねて返します。
配列の項目（`claims_supported`）は、重複を除いてつなぎ、ほかの項目は機能の値で置き換えます。

`end_session_endpoint` は、前提の `rp-initiated-logout` の機能が載せます。
フロントチャネルの値は [フロントチャネルの discovery の値](../../frontchannel-logout/frontchannel-discovery/) で、`check_session_iframe` は [check_session_iframe と session_state を出す](../../session-management/) で扱います。

## したこと

`backchannel-logout` の機能を有効にした OP は、ディスカバリの文書に次の値を載せるようになりました。

- `backchannel_logout_supported`：`true`
- `backchannel_logout_session_supported`：`true`
- `claims_supported`：OP がもともと載せる claim に、`sid` を足します。

機能を有効にしない OP には、機能のディレクトリが生成されないので、どの値も載りません。
RFC 8414 のメタデータのエンドポイント（`oauth-authorization-server-metadata` の機能）も、同じ文書を返すので、同じ値が載ります。

`backchannel_logout_session_supported` を `true` にできるのは、2 つの実装がそろうからです。
1 つは、この機能が `session.identifiesSessions` を `true` にし、[ID Token に sid を入れる](../../session-id/) の実装で、ブラウザのセッションから発行する ID Token に `sid` が入ることです。
もう 1 つは、[ログアウトトークンの claim と署名](../logout-token-claims/) と [ログアウトトークンの typ、有効期限、sub と sid](../logout-token-typ-and-lifetime/) で、ログアウトトークンに `sid` を入れることです。
後のケースで人が選んだ案 A のとおり、OP はどのクライアントへのログアウトトークンにも `sid` を入れます。

## 根拠

実装したのは、`backchannel-logout` の機能の `feature.ts` の `discovery` が返す項目です。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
バックチャネルへの対応を示す値、`sid` を渡せることを示す値、`sid` を `claims_supported` に載せるかです。

**なぜこの条文を引くか**：OP がバックチャネルのログアウトへの対応をディスカバリで示す値を定めるのは、Back-Channel Logout 1.0 §2.1 です。
最初の値の説明を引きます。

> If the OpenID Provider supports OpenID Connect Discovery 1.0
> [OpenID.Discovery], it uses this metadata value to advertise its
> support for back-channel logout:
>
> backchannel_logout_supported
> OPTIONAL.  Boolean value specifying whether the OP supports back-
> channel logout, with "true" indicating support.  If omitted, the
> default value is "false".
>
> — OIDC Back-Channel Logout 1.0 §2.1

**この条文から決まること**：ディスカバリに対応する OP は、この値でバックチャネルのログアウトへの対応を示します。
値そのものは任意（OPTIONAL）ですが、省くと `false`、つまり対応しないと読まれます。
そのため、バックチャネルで知らせる OP が対応を伝える形は、`true` を載せることの一つだけです。
この OP は、ディスカバリのエンドポイントをいつも持っています。

**なぜこの条文を引くか**：同じ §2.1 は、続けて、`sid` を渡せるかを示す値を定めています。

> It SHOULD also register this related metadata value:
>
> backchannel_logout_session_supported
> OPTIONAL.  Boolean value specifying whether the OP can pass a
> "sid" (session ID) Claim in the Logout Token to identify the RP
> session with the OP.  If supported, the "sid" Claim is also
> included in ID Tokens issued by the OP.  If omitted, the default
> value is "false".
>
> — OIDC Back-Channel Logout 1.0 §2.1

**この条文から決まること**：OP は、この値も載せるべきです（SHOULD）。
値は、OP がログアウトトークンに `sid` を入れられるかを示し、入れられるなら、OP が発行する ID Token にも `sid` が入ります。
この OP は、機能を有効にすると、ログアウトトークンと ID Token の両方に `sid` を入れるので、値は `true` です。
SHOULD に従う形は、実際の振る舞いに合う値を載せることの一つだけです。

**なぜこの条文を引くか**：ID Token に入る `sid` を `claims_supported` に載せるかは、OP のメタデータを定める OIDC Discovery 1.0 §3 の `claims_supported` の説明で確かめます。

> claims_supported
> RECOMMENDED.  JSON array containing a list of the Claim Names of
> the Claims that the OpenID Provider MAY be able to supply values
> for.  Note that for privacy or other reasons, this might not be an
> exhaustive list.
>
> — OIDC Discovery 1.0 §3

**この条文から決まること**：`claims_supported` は、OP が値を渡せる claim の名前の一覧で、載せることが推奨（RECOMMENDED）されています。
この OP は、いまも `claims_supported` を載せ、ID Token に入れる `auth_time` や `at_hash` を並べています。
ハイブリッドフローの機能も、ID Token に入れる `c_hash` を、自分の `discovery` で足しています。
機能を有効にした OP は、ID Token に `sid` を入れるので、同じ形で `sid` を足します。
一覧が網羅的でなくてもよいとも書かれているので、載せないことも条文には反しませんが、載せる claim を ID Token の中身に合わせてきた今の一覧と食い違います。

引いた条文を合わせて読むと、バックチャネルで知らせる OP は、対応と `sid` を渡せることを、2 つの値の `true` で示すことになり、選ぶ余地は残りません。
`claims_supported` の `sid` は、推奨の一覧を ID Token の中身に合わせる今の OP の決め方に従うもので、ほかの形を選ぶ理由はありません。
フロントチャネルの機能も `sid` を足しますが、`discoveryOf()` が配列の重複を除くので、`sid` は一つだけ載ります。
Session Management の機能は、ID Token に `sid` を入れないので、`claims_supported` に足しません。

## 確かめ方

先頭の `tests` 欄に挙げたテストで確かめています。
Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/backchannel-logout/feature.ts` は Hono と同じ内容で、テストは Hono の側にだけあります。

- `backchannel-logout/feature.test.ts` の `backchannelLogout`：`claims_supported: ['sub', 'iss']` を載せる OP に機能を重ねると、`discoveryOf()` が `backchannel_logout_supported: true`、`backchannel_logout_session_supported: true` を返し、`claims_supported` がもとの claim を残したまま `['sub', 'iss', 'sid']` になることを確かめます。機能の `session.identifiesSessions` が `true` で、`identifiesSessionsOf()` が `true` を返すことと、機能がディスカバリと `session` のフックのほかに何も持たないことも確かめます。
- `endpoints/discovery/pipeline.test.ts` の `discoveryApp`：apps/hono の、機能を有効にした OP のディスカバリの文書全体を比べ、2 つの値が `true` で載り、`claims_supported` の `sid` が一つだけ載ることを確かめます。この OP では、`frontchannel-logout` の機能も `sid` を足します。
- `features/feature.test.ts` の `discoveryOf`：機能が足す配列の値を、もとの配列に重複なくつなぐことを確かめます。

機能を有効にしない OP に値が載らないことは、機能のディレクトリと `features/enabled.ts` の行が生成されないことで決まります。
この機能に限って、それを確かめるテストはありません。

OIDF Conformance Suite の `oidcc-backchannel-logout-discovery-endpoint-verification` は、OP のディスカバリの文書を取り、`backchannel_logout_supported` が `true` であること（`CheckDiscEndpointBackchannelLogoutSupported`）と、`backchannel_logout_session_supported` が `true` であること（`CheckDiscEndpointBackchannelLogoutSessionSupported`）を確かめます。
Suite のコメントは、後者は仕様では任意だが、認定には `sid` への対応を求める、と書いています。
同じモジュールは、`end_session_endpoint` があること（`CheckDiscEndSessionEndpoint`）と、文書のエンドポイントがすべて `https` であること（`CheckDiscEndpointAllEndpointsAreHttps`）も確かめます。
`claims_supported` は確かめません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
