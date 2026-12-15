---
title: "ログアウトのメタデータの置き場所"
description: post_logout_redirect_uris とフロントチャネル・バックチャネルのログアウトの URI を、OP がクライアントごとにどこに持ち、動的クライアント登録でも受け付けるかを決めたケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC RP-Initiated Logout 1.0 §3.1
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC Back-Channel Logout 1.0 §2.2
  - RFC 7591 §2
focus: [ register ]
tests:
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.test.ts › postLogoutRedirectUrisOf › should return the postLogoutRedirectUris of a registered client'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.test.ts › postLogoutRedirectUrisOf › should return the post_logout_redirect_uris of the registration metadata of a dynamically registered client'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.test.ts › postLogoutRedirectUrisOf › should prefer the member to the registration metadata when a client has both'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.test.ts › postLogoutRedirectUrisOf › should return no URI for a client without them, for a value that is not an array, and drop the elements that are not strings'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should return the frontchannelLogoutUri of a registered client'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should return the frontchannel_logout_uri of the registration metadata of a dynamically registered client'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should prefer the member to the registration metadata when a client has both'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should return undefined for a client without it, for a value that is not a string and for an empty string'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › backchannelLogoutUriOf › should return the backchannelLogoutUri of a registered client'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › backchannelLogoutUriOf › should return the backchannel_logout_uri of the registration metadata of a dynamically registered client'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › backchannelLogoutUriOf › should prefer the member to the registration metadata when a client has both'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › backchannelLogoutUriOf › should return undefined for a client without it, for a value that is not a string and for an empty string'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts › registerPostLogoutRedirectUris › should register post_logout_redirect_uris, keep it with the stored client and return it in the 201 response'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should register frontchannel_logout_uri and frontchannel_logout_session_required, keep them with the stored client and return them'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should register backchannel_logout_uri and backchannel_logout_session_required, keep them with the stored client and return them'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should redirect to the registered post_logout_redirect_uri with state appended'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should redirect to a post_logout_redirect_uri of the registration metadata of a dynamically registered client'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should return the frontchannelLogoutUri of a registered client'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/client-metadata.test.ts › frontchannelLogoutUriOf › should return the frontchannel_logout_uri of the registration metadata of a dynamically registered client'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with post_logout_redirect_uris › should register post_logout_redirect_uris, keep it with the stored client and return it'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a backchannel_logout_uri › should register backchannel_logout_uri and backchannel_logout_session_required, keep them with the stored client and return them'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a frontchannel_logout_uri › should register frontchannel_logout_uri and frontchannel_logout_session_required, keep them with the stored client and return them'
  - 'tests/conformance/scripts/create-op-config.test.mjs › logout plans › static client › should give the client of the Back-Channel Logout OP plan its post_logout_redirect_uri and backchannel_logout_uri'
  - 'tests/conformance/scripts/create-op-config.test.mjs › logout plans › static client › should give the client of the Front-Channel Logout OP plan its frontchannel_logout_uri, and the other plans neither'
  - 'tests/e2e/specs/rp-initiated-logout.spec.ts › RP-Initiated Logout (RP-Initiated Logout 1.0) › should log out through the RP link and return with state, ending SSO'
conformance:
  - oidcc-rp-initiated-logout
  - oidcc-rp-initiated-logout-bad-post-logout-redirect-uri
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

ログアウトに使う 5 つのクライアントメタデータを、OP がどこに持つかと、そう決めた根拠を確かめるためのページです。
5 つは、`post_logout_redirect_uris`、`frontchannel_logout_uri`、`frontchannel_logout_session_required`、`backchannel_logout_uri`、`backchannel_logout_session_required` です。
これまでの OP は、`post_logout_redirect_uris` だけを、クライアントとは別の設定に持っていました。
3 つの案を比べ、案 A に決まり、その形で実装しました。
選んだ置き場所から値を読むコードは、親の実装方針 [ログアウトのメタデータをクライアントに持たせる](../) の「実装」にあります。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 3 として尋ね、実装の前に「案 A」で合意し、その形で実装しました。
選ぶ判断は残っていません。
会話で示したのは案 A と案 B で、案 C は、比べるためにこの記録で足した案です。

会話の問い 3 には、次の 2 点を書いていませんでした。
どちらも「したこと」に書いた案 A の形に含まれるので、合意したときの理解と合っているかを確かめてください。

- メンバーは、値を使う機能の `config.ts` が足す。`frontchannel-logout` を有効にしない OP の `RegisteredClient` には、`frontchannelLogoutUri` などのメンバーがない。
- 機能を有効にしていない OP は、動的クライアント登録で送られたその機能の値を、理解しないメタデータとして捨てる。

次の点は、合意したときのこの記録には書いていませんでした。
実装のときに「したこと」へ足したので、これでよいかを確かめてください。

- `frontchannel_logout_uri` と `backchannel_logout_uri` を読む関数は、空の文字列を、URI を登録していないものとして扱う。

## いま見ているところ

図の「クライアントを登録する」の箱です。
OP がクライアントを知る道は 2 つあります。
設定やデータベースに登録した静的なクライアントと、`POST /register`（動的クライアント登録）で登録したクライアントです。
このケースは、どちらのクライアントについても、ログアウトのメタデータをどこに持つかを決めます。

親の方針の「実装」には、各機能の `config.ts` が `RegisteredClient` にメンバーを足すコードと、そのメンバーを読む `postLogoutRedirectUrisOf()` などの関数を示しました。
そのコードは、このケースで選ばれた案 A の形です。

動的クライアント登録で受け取った URI の形を確かめることは、[登録するログアウトの URI を確かめる](../logout-uri-validation/) で扱います。
そのケースは値の形を決め、このケースは値の置き場所を決めます。
ここで決めた置き場所から、ログアウトのエンドポイントが登録された値を読む処理は、次の実装方針 [登録されていないリダイレクト先で確認画面を出す](../../unregistered-post-logout-redirect/) が扱います。

## したこと

選ばれた案 A を、次の形で実装しました。

5 つの値を、どれもクライアントのメタデータとして `RegisteredClient` に持たせました。
メンバーは、値を使う機能の `config.ts` が足します。

| メタデータ | `RegisteredClient` のメンバー | メンバーを足す機能 |
| --- | --- | --- |
| `post_logout_redirect_uris` | `postLogoutRedirectUris?: string[]` | `rp-initiated-logout` |
| `frontchannel_logout_uri` | `frontchannelLogoutUri?: string` | `frontchannel-logout` |
| `frontchannel_logout_session_required` | `frontchannelLogoutSessionRequired?: boolean` | `frontchannel-logout` |
| `backchannel_logout_uri` | `backchannelLogoutUri?: string` | `backchannel-logout` |
| `backchannel_logout_session_required` | `backchannelLogoutSessionRequired?: boolean` | `backchannel-logout` |

静的なクライアントは、このメンバーで値を持ちます。
メモリのデータベースはクライアントと一緒に、SQL と KV のデータベースはクライアントのペイロードに、このメンバーを保存します。
そのため、データベースのスキーマは変えていません。

動的クライアント登録では、機能ごとの登録のステップが値を確かめ、登録するクライアントのメタデータに、仕様の名前（`post_logout_redirect_uris` など）で入れます。
保存されたクライアントは、その値を `registrationMetadata` に持ちます。
値を読む関数（`postLogoutRedirectUrisOf()`、`frontchannelLogoutUriOf()`、`backchannelLogoutUriOf()`）は、メンバーを先に読み、なければ `registrationMetadata` を読みます。
`post_logout_redirect_uris` が配列でなければ、戻り先はないものとして空の配列を返します。
2 つの URI は、文字列でないときと空の文字列のときに、登録していないものとして `undefined` を返します。
機能を有効にしていない OP では、登録エンドポイントにその機能のステップがないので、その機能の値は理解しないメタデータとして捨てられます。

`frontchannel_logout_session_required` と `backchannel_logout_session_required` も、受け付けて保存し、登録の応答で返します。
ただし、通知を送るときには、この値を読みません。
logout token に `sub` と `sid` を常に入れると決めた [ログアウトトークンの typ、有効期限、sub と sid](../../backchannel-logout/logout-token-typ-and-lifetime/) と、iframe の URI に `iss` と `sid` を常に付けると決めた [iframe の URI に付ける iss と sid](../../frontchannel-logout/iss-and-sid-parameters/) のとおり、OP はこの値によらず `sid` を送るからです。
2 つのケースは、どちらも 2026-12-15 に会話で案 A が選ばれています。

これまでの設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` と、その値を渡す環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` は消しました。
この変更を決めた時点では、`rp-initiated-logout` は実験的な機能だったので、互換を保つ道は残していません。
同じ PR で、この機能を拡張機能に移しましたが、互換を保つ道は足していません。
changeset（`.changeset/cli-logout-profiles.md`）には、破壊的変更として、値をクライアントの `postLogoutRedirectUris` へ移すよう書きました。

## 根拠

実装するのは、ログアウトのメタデータの置き場所と、それを読む関数です。
これを決めるには、仕様が 5 つの値を、クライアントの登録の一部として定めているのか、OP 全体の設定として定めているのかを確かめる必要がありました。
あわせて、機能を有効にしていない OP が、動的クライアント登録で送られた値をどう扱うかも確かめました。

**なぜこの条文を引くか**：`post_logout_redirect_uris` を定めるのは、RP-Initiated Logout 1.0 のクライアント登録のメタデータの節です。
値がクライアントごとのものか、いつ登録に含められるかが書かれているので、節の全体を引きます。

> This Client Metadata parameter MAY be included in the Client's
> Registration information when RP-Initiated Logout and Dynamic
> Registration are supported:
>
> post_logout_redirect_uris
>
> OPTIONAL.  Array of URLs supplied by the RP to which it MAY
> request that the End-User's User Agent be redirected using the
> "post_logout_redirect_uri" parameter after a logout has been
> performed.  These URLs SHOULD use the "https" scheme and MAY
> contain port, path, and query parameter components; however, they
> MAY use the "http" scheme, provided that the Client Type is
> "confidential", as defined in Section 2.1 of OAuth 2.0 [RFC6749],
> and provided the OP allows the use of "http" RP URIs.
>
> — OIDC RP-Initiated Logout 1.0 §3.1

**この条文から決まること**：`post_logout_redirect_uris` は、RP が登録するクライアントメタデータ（Client Metadata parameter）で、値は URL の配列です。
RP-Initiated Logout と動的クライアント登録に対応する OP では、クライアントの登録情報に含めてよい（MAY）と書かれています。
動的クライアント登録を使わずに登録したクライアントの値を、OP がどこに持つかは書かれていません。
これまでの OP のように、クライアントとは別の設定に持つことも、条文は禁じていません。
URL の形と `http` の定めは、[登録するログアウトの URI を確かめる](../logout-uri-validation/) で読みます。

**なぜこの条文を引くか**：`frontchannel_logout_uri` を定める Front-Channel Logout 1.0 の §2 は、最初の文で、RP がログアウトの URI をどう登録するかを書いています。

> RPs supporting HTTP-based logout register a logout URI with the OP as
> part of their client registration.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：フロントチャネルのログアウトの URI は、クライアントの登録の一部（as part of their client registration）として、RP が OP に登録します。
動的クライアント登録に限った文ではないので、静的なクライアントも、クライアントごとにこの URI を持ちます。
OP 全体で一つの値にする読み方はできません。

**なぜこの条文を引くか**：同じ §2 は、動的クライアント登録で使うメタデータの名前と、値の型を定めています。
`frontchannel_logout_session_required` も同じ箇所にあるので、2 つの定義を続けて引きます。

> If the RP supports OpenID Connect Dynamic Client Registration 1.0
> [OpenID.Registration], it uses this metadata value to register the
> logout URI:
>
> frontchannel_logout_uri
>
> OPTIONAL.  RP URL that will cause the RP to log itself out when
> rendered in an iframe by the OP.  This URL SHOULD use the "https"
> scheme and MAY contain port, path, and query parameter components;
> however, it MAY use the "http" scheme, provided that the Client
> Type is "confidential", as defined in Section 2.1 of OAuth 2.0
> [RFC6749], and provided the OP allows the use of "http" RP URIs.
> An "iss" (issuer) query parameter and a "sid" (session ID) query
> parameter MAY be included by the OP to enable the RP to validate
> the request and to determine which of the potentially multiple
> sessions is to be logged out; if either is included, both MUST be.
>
> It SHOULD also register this related metadata value:
>
> frontchannel_logout_session_required
>
> OPTIONAL.  Boolean value specifying whether the RP requires that
> "iss" (issuer) and "sid" (session ID) query parameters be included
> to identify the RP session with the OP when the
> "frontchannel_logout_uri" is used.  If omitted, the default value
> is "false".
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：動的クライアント登録では、`frontchannel_logout_uri`（URL）と `frontchannel_logout_session_required`（真偽値で、省略すると `false`）の名前で登録します。
案 A の `RegisteredClient` のメンバーは、この型に合わせて `string` と `boolean` にしました。
`iss` と `sid` を付けるかどうかは、[iframe の URI に付ける iss と sid](../../frontchannel-logout/iss-and-sid-parameters/) のケースが決めます。

**なぜこの条文を引くか**：`backchannel_logout_uri` を定める Back-Channel Logout 1.0 の §2.2 も、最初の文で登録のしかたを書いています。

> Relying Parties supporting back-channel-based logout register a
> back-channel logout URI with the OP as part of their client registration.
>
> — OIDC Back-Channel Logout 1.0 §2.2

**この条文から決まること**：バックチャネルのログアウトの URI も、フロントチャネルと同じに、クライアントの登録の一部として RP が登録します。
こちらも、静的なクライアントを含め、クライアントごとの値です。

**なぜこの条文を引くか**：同じ §2.2 の後半が、動的クライアント登録で使う名前と型を定めています。

> If the RP supports OpenID Connect Dynamic Client Registration 1.0
> [OpenID.Registration], it uses this metadata value to register the
> back-channel logout URI:
>
> backchannel_logout_uri
>
> OPTIONAL.  RP URL that will cause the RP to log itself out when
> sent a Logout Token by the OP.  This URL SHOULD use the "https"
> scheme and MAY contain port, path, and query parameter components;
> however, it MAY use the "http" scheme, provided that the Client
> Type is "confidential", as defined in Section 2.1 of OAuth 2.0
> [RFC6749], and provided the OP allows the use of "http" RP URIs.
>
> It SHOULD also register this related metadata value:
>
> backchannel_logout_session_required
>
> OPTIONAL.  Boolean value specifying whether the RP requires that a
> "sid" (session ID) Claim be included in the Logout Token to
> identify the RP session with the OP when the
> "backchannel_logout_uri" is used.  If omitted, the default value
> is "false".
>
> — OIDC Back-Channel Logout 1.0 §2.2

**この条文から決まること**：動的クライアント登録では、`backchannel_logout_uri`（URL）と `backchannel_logout_session_required`（真偽値で、省略すると `false`）の名前で登録します。
案 A のメンバーの型も、フロントチャネルと同じに `string` と `boolean` にしました。
logout token に `sid` を入れるかどうかは、[ログアウトトークンの typ、有効期限、sub と sid](../../backchannel-logout/logout-token-typ-and-lifetime/) のケースが決めます。

**なぜこの条文を引くか**：値を使う機能ごとにメンバーと登録のステップを分けると、機能を有効にしていない OP の登録エンドポイントには、その値を確かめるステップがありません。
その OP が送られた値をどう扱うべきかは、動的クライアント登録を定める RFC 7591 の §2 にあります。

> Extensions and profiles of this specification can expand this list
> with metadata names and descriptions registered in accordance with
> the IANA Considerations in Section 4 of this document.  The
> authorization server MUST ignore any client metadata sent by the
> client that it does not understand (for instance, by silently
> removing unknown metadata from the client's registration record
> during processing).
>
> — RFC 7591 §2

**この条文から決まること**：認可サーバーは、理解しないクライアントメタデータを無視しなければなりません（MUST）。
いまの登録エンドポイントも、メタデータを検証するステップ（`validateRegistrationMetadata()`）が、理解しないメタデータを黙って捨てています。
そのため、案 A で機能を有効にしていない OP は、その機能のログアウトのメタデータを登録しません。
条文に従うために、機能を有効にしていない OP へ、別の処理を足す必要はありません。

引いた条文は、5 つの値をクライアントごとのメタデータと定め、動的クライアント登録での名前と型を決めています。
一方で、静的なクライアントの値を OP がどこに持つかと、動的クライアント登録で受け付けるかどうかは決めていません。
そこに選ぶ余地が残るので、選ぶ必要があるケースにしました。

## 比べた案

- **案 A（推奨）**：5 つの値を、どれも `RegisteredClient` のメンバーにし、値を使う機能の `config.ts` が足す。動的クライアント登録でも、機能ごとのステップで受け付ける。いまの設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` と環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` は消し、changeset で知らせる。値の出どころがクライアントの一か所になり、静的なクライアントも動的クライアント登録のクライアントも、同じ関数で読める。メンバーは、どのデータベースでもスキーマを変えずにクライアントと一緒に保存され、機能を外して生成するとメンバーも消える。Conformance の手元の実行（`tests/conformance/scripts/create-op-config.mjs`）は、すでに静的なクライアントに、このメンバーの名前で値を書いている。失うのは互換で、いまの設定や環境変数を使っている利用者は、値をクライアントへ移す必要がある。
- **案 B**：案 A のメンバーと登録のステップを足したうえで、いまの設定と環境変数も残し、`post_logout_redirect_uris` を両方から読む。いまの利用者は何も変えずに済む。値の出どころが二つになり、両方にあるときにどちらを使うか（足し合わせるか、片方を優先するか）を決めて説明する必要がある。フロントチャネルとバックチャネルの値はクライアントにしかないので、`post_logout_redirect_uris` だけが二か所から読まれる。
- **案 C**：いまの `post_logout_redirect_uris` と同じに、フロントチャネルとバックチャネルの URI と真偽値も、機能ごとの設定にクライアント ID をキーにして持つ。`RegisteredClient` は変えず、互換も保てる。設定は `globalThis` に置いたプロセスに一つの値で、データベースに保存されない。そのため、データベースに登録したクライアントの値も、起動のたびに別の経路（いまは環境変数）で設定へ渡す必要がある。`packages/live-op` は、いまでもこの設定がプロセスに一つしかないために、ワークスペースごとに値を入れ替えている（`src/workspace.ts`）。動的クライアント登録で受け付けるには、登録のステップがクライアントの記録ではなくこの設定に書き込むことになり、静的なクライアントと同じ関数では読めない。受け付けなければ、OIDF Conformance Suite のログアウトの計画を、動的クライアント登録（`client_registration=dynamic_client`）で走らせられない。

## 確かめ方

`tests` 欄のテストが、値の置き場所と、値を読む関数を確かめます。

- 値を読む関数：`client-metadata.test.ts`（`rp-initiated-logout`、`frontchannel-logout`、`backchannel-logout`）が、静的なクライアントのメンバーを返すこと、動的クライアント登録のクライアントの `registrationMetadata` の値を返すこと、両方にあるときはメンバーを返すこと、値がないときや形が違うときに値を返さないことを確かめます。Next.js の雛形には、`frontchannel-logout` の同じテストを置きました。`rp-initiated-logout` と `backchannel-logout` の読む関数は、Next.js でも Hono と同じコードですが、Next.js のテストはありません。
- 動的クライアント登録：3 つの登録のステップのテストが、`POST /register` で値を登録すると、保存したクライアントの `registrationMetadata` に値が入り、201 の応答でも返ることを確かめます。Next.js の雛形では、`register/route.test.ts` が同じことを確かめます。
- ログアウトのエンドポイント：`process-end-session-request.test.ts` が、データベースに登録したクライアントの `postLogoutRedirectUris` と、動的クライアント登録のクライアントの `post_logout_redirect_uris` のどちらからも、戻り先を読んでリダイレクトすることを確かめます。
- E2E：`tests/e2e/specs/rp-initiated-logout.spec.ts` が、`OIDC_CLIENTS_JSON` の `e2e-client` の `postLogoutRedirectUris` に書いた戻り先へ、ログアウトの後にリダイレクトされることを確かめます。
- Conformance のハーネス：`create-op-config.test.mjs` が、ログアウトの計画の静的なクライアントに、Suite の戻り先とログアウトの URI をメンバーの名前で書くことを確かめます。

機能を外して生成した OP に、その機能のメンバーと登録のステップが残らないことを、直接確かめるテストはありません。
CLI の `test:matrix` は、ログアウトの機能をそれぞれ一つだけ有効にした組み合わせを含め、生成したコードが型検査を通ることを確かめています。
理解しないメタデータを捨てることも、ログアウトのメタデータでは確かめていません。
ほかのメタデータでは、`apps/hono/src/oidc-provider/features/dynamic-client-registration/registration-request.test.ts` の `unknown metadata (RFC 7591 Section 2 MUST ignore)` が確かめています。

このリポジトリの実行では、OIDF Conformance Suite の次の 4 つの検査は、どれも静的なクライアントに登録した値を使います。
ログアウトの計画を `client_registration=static_client` で走らせ（`tests/conformance/scripts/create-op-config.mjs` の `logoutTestPlanFor()`）、値をクライアントのメンバーに書くからです。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、`oidcc-rp-initiated-logout`、`oidcc-frontchannel-rp-initiated-logout`、`oidcc-backchannel-rp-initiated-logout` は、6 つの `response_type` のどれでも PASSED になりました。
`oidcc-rp-initiated-logout-bad-post-logout-redirect-uri` は、どれでも、FAILURE と WARNING を出さずに、スクリーンショットを求める REVIEW で終わりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

- `oidcc-rp-initiated-logout`：ログインの後に、OP が登録した `post_logout_redirect_uri` へ `state` を付けて戻すことと、その後の `prompt=none` の認可リクエストがエラーになることを検査します。OP が静的なクライアントの `postLogoutRedirectUris` を読めていなければ、戻り先へ戻らず、検査は通りません。
- `oidcc-frontchannel-rp-initiated-logout`：ログアウトの後に、OP がブラウザにクライアントの `frontchannel_logout_uri` を読み込ませ、登録した `post_logout_redirect_uri` へ戻すことと、その後の `prompt=none` の認可リクエストがエラーになることを検査します。Suite は、`frontchannel_logout_uri` への要求と `post_logout_redirect_uri` への戻りの両方が届くまで検査を進めないので、OP がクライアントの値を読めていなければ、検査は通りません。
- `oidcc-backchannel-rp-initiated-logout`：OP がクライアントの `backchannel_logout_uri` へ logout token を送り、登録した `post_logout_redirect_uri` へ戻すことと、その後の `prompt=none` の認可リクエストがエラーになることを検査します。
- `oidcc-rp-initiated-logout-bad-post-logout-redirect-uri`：登録していない `post_logout_redirect_uri` を送り、OP がリダイレクトせず、エラーの画面か確認の画面を出すことを検査します。登録した戻り先が呼ばれると、検査は落ちます。画面は、スクリーンショットで確かめます。登録した値を OP が読めていなくてもリダイレクトはしないので、OP が登録した値を読めているかは、この検査では分かりません。それは、上の 3 つの検査が確かめます。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 3 の、ログアウトの 5 つの値をクライアントのメタデータに置いて動的登録でも受け付け、いまの設定と環境変数を消して changeset で知らせる案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`rp-initiated-logout` を実験的な機能から拡張機能に移したので、互換を保つ道を残さなかった理由を、決めた時点のこととして書き直した。合意した案と振る舞いは変えていない。
