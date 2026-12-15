---
title: "登録するログアウトの URI を確かめる"
description: 動的クライアント登録で post_logout_redirect_uris とフロントチャネル・バックチャネルのログアウトの URI を受け付けるときに、OP がどの値を断るかを決めたケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC Back-Channel Logout 1.0 §2.2
  - OIDC RP-Initiated Logout 1.0 §3.1
  - RFC 7591 §2
  - RFC 7591 §3.2.2
focus: [ register ]
tests:
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts › registerPostLogoutRedirectUris › should register post_logout_redirect_uris, keep it with the stored client and return it in the 201 response'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts › registerPostLogoutRedirectUris › should register an empty post_logout_redirect_uris'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts › registerPostLogoutRedirectUris › should refuse post_logout_redirect_uris that is %s with an uncacheable 400 invalid_client_metadata, and store nothing'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts › registerPostLogoutRedirectUris › should check the value a customClientMetadata validator registered in place of the value of the request'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should register a URI on the origin of any of the redirect_uris'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should refuse a frontchannel_logout_uri that is %s with an uncacheable 400 invalid_client_metadata, and store nothing'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should register an http URI on the origin of an http loopback redirect_uri for a confidential client, and refuse it for a public client'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should refuse a frontchannel_logout_session_required that is %s'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should register frontchannel_logout_session_required false and no frontchannel_logout_uri when the request omits both'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts › registerFrontchannelLogoutMetadata › should answer an invalid backchannel_logout_uri first'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should refuse a backchannel_logout_uri that is %s with an uncacheable 400 invalid_client_metadata, and store nothing'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should register an http URI for a confidential client while allowInsecureClientJwksUri is %s'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should refuse an http URI for a public client while allowInsecureClientJwksUri is %s, and register an https URI for it'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should register an https URI of %s, leaving the rule of the target to the delivery'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should refuse a backchannel_logout_session_required that is %s'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should register backchannel_logout_session_required false and no backchannel_logout_uri when the request omits both'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts › registerBackchannelLogoutMetadata › should answer an invalid post_logout_redirect_uris first'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Origin of a redirect URI › should accept a URI on the origin of a registered redirect URI'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Origin of a redirect URI › should accept a URI on the origin of a registered redirect URI'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Origin of a redirect URI › should reject a URI on another host or port'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Origin of a redirect URI › should reject a URI on another host or port'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Form of the URI › should reject a relative URI and a URI with a fragment'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Form of the URI › should reject a relative URI and a URI with a fragment'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Form of the URI › should accept http only when it is allowed'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/logout-uri.test.ts › isRegistrableFrontChannelLogoutUri › Form of the URI › should accept http only when it is allowed'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with post_logout_redirect_uris › should refuse post_logout_redirect_uris with %s'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a backchannel_logout_uri › should refuse a backchannel_logout_uri that is %s'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a backchannel_logout_uri › should register %s, leaving the rule of the target to the delivery'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a backchannel_logout_uri › should refuse a backchannel_logout_session_required that is not a boolean'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a frontchannel_logout_uri › should refuse a frontchannel_logout_uri that is %s'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a frontchannel_logout_uri › should register an http URI on the origin of an http loopback redirect_uri for a confidential client only'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client with a frontchannel_logout_uri › should refuse a frontchannel_logout_session_required that is not a boolean'
prs: [320]
---

## このページを読む目的

動的クライアント登録でログアウトの URI を受け付けるときに、OP がどの値を断るかを、仕様の条文から辿るためのページです。
仕様が MUST で決めている部分と、OP に任せている部分を分けて書きました。
値をどこに持つかを決めた [ログアウトのメタデータの置き場所](../client-metadata-location/) を先に読むと、どのステップの話かが分かります。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、人の合意を待たずに実装しました。
動的クライアント登録でログアウトの URI を受け付けることは、[ログアウトのメタデータの置き場所](../client-metadata-location/) のケースで決まりました（2026-12-15 に会話で問い 3 の案 A が選ばれた）。
次の点を確かめてください。

- フロントチャネルとバックチャネルのログアウトの URI が、絶対 URI で、フラグメントを持たないことと、フロントチャネルのログアウトの URI のスキーム・ホスト・ポートが、登録する `redirect_uris` のどれかと同じであることは、仕様が決めていて選ぶ余地がない、という見立てでよいか。
- 仕様が OP に任せている次の点を、「したこと」の形で決めてよいか。選ぶ余地があると見るなら、選ぶ必要があるケースに分けます。
  - `http` を認める範囲：`post_logout_redirect_uris` は `redirect_uris` と同じにループバックのホストだけで、パブリッククライアントにも認める。`frontchannel_logout_uri` と `backchannel_logout_uri` は機密クライアントにだけ認める。
  - 規則に反する登録を、既定値に置き換えずに、400 の `invalid_client_metadata` で断ること。
  - 空の `post_logout_redirect_uris` を、戻り先のないクライアントとして登録すること。実装のときに決めました。
  - `frontchannel_logout_session_required` と `backchannel_logout_session_required` を、真偽値でなければ断り、省略されれば `false` として登録して、登録の応答で返すこと。
- `backchannel_logout_uri` の登録に、OP がログアウトトークンを送る先の規則（`https` の公開されたホストだけ）も当てて断るか。いまの実装は、登録のときには当てていません。そのため、機密クライアントは `http` の URI やプライベートアドレスの URI を登録でき、201 の応答を受け取ります。設定の `allowInsecureClientJwksUri` が `false` なら、OP はそこへ送らず、送らなかったホストと理由をログに残すだけです。登録のときにも当てるなら、選ぶ必要があるケースに分けて案を出します。
- 静的なクライアント（設定やデータベースに登録したクライアント）の値を、登録のときに確かめない形でよいか。使うときには、次の確かめだけをしています。仕様の形の規則（フラグメントがないこと、フロントチャネルのオリジンの一致）は、静的なクライアントには当てていません。
  - `frontchannel_logout_uri` は、`https` か `http` の絶対 URI だけを iframe で開く（`isOpenableFrontchannelLogoutUri()`）。
  - `backchannel_logout_uri` は、送る先の規則に通る URI にだけ送る（`isAllowedBackchannelLogoutUri()`）。
  - `post_logout_redirect_uri` は、登録した値と完全に一致したときだけ使う。iframe の画面からスクリプトで戻るときは、`javascript:` などの危険なスキームの戻り先を使わない（`scriptRedirectTargetOf()`）。302 のリダイレクトでは、スキームを確かめない。ブラウザは `Location` ヘッダーの `javascript:` の URL へ移らないからである。

## いま見ているところ

図の「クライアントを登録する」の箱のうち、`POST /register`（動的クライアント登録）で受け取ったログアウトの URI を確かめるところです。
親の方針 [ログアウトのメタデータをクライアントに持たせる](../) の「実装」で示した、機能ごとの 3 つの登録のステップ（`registerPostLogoutRedirectUris()`、`registerBackchannelLogoutMetadata()`、`registerFrontchannelLogoutMetadata()`）から出てきた検討です。
どのステップも、登録のメタデータからその機能の値を取り出し、確かめてから、登録するクライアントのメタデータに入れます。

値をどこに持つかは [ログアウトのメタデータの置き場所](../client-metadata-location/) が決め、このページは値の形だけを決めます。
OP が logout token を送る先の規則は、[ログアウトリクエストの送り方](../../backchannel-logout/logout-request-delivery/) のケースが決めます。
そのケースでは、2026-12-15 に会話で問い 7 の案 A が選ばれ、`jwks_uri` と同じ規則で、`https` の公開されたホストにだけ送ることになりました。

## したこと

動的クライアント登録で、値を次のように確かめて受け付けるようにしました。

- `post_logout_redirect_uris`（機能 `rp-initiated-logout`）：文字列の配列で、どの要素も `URL` として読める絶対 URI で、`redirect_uris` と同じ規則に通ること。規則は core の `validateRegisteredRedirectUris()` のもので、フラグメントがないこと、スキームがあること、`javascript:` などの危険なスキームでないこと、`http` ならホストがループバックアドレスであることを確かめます。空の配列は、戻り先のないクライアントとして登録します。
- `frontchannel_logout_uri`（機能 `frontchannel-logout`）：文字列で、絶対 URI で、フラグメントがなく、スキーム・ホスト・ポートが、登録する `redirect_uris` のどれかと同じであること。スキームは `https` で、`http` は機密クライアントにだけ認めます。判定には `packages/experimental` の `isRegistrableFrontChannelLogoutUri()` を使います。
- `backchannel_logout_uri`（機能 `backchannel-logout`）：文字列で、絶対 URI で、フラグメントがないこと。スキームは `https` で、`http` は機密クライアントにだけ認めます。
- `frontchannel_logout_session_required` と `backchannel_logout_session_required`：真偽値でなければ断り、省略されれば `false` として登録し、登録の応答で返します。DPoP の `dpop_bound_access_tokens` の登録と同じ形です。

フラグメントは、空のフラグメント（末尾の `#`）も断ります。
動的クライアント登録の設定の `customClientMetadata` で、前のステップが値を入れていれば、リクエストの値の代わりにその値を確かめます。

規則に反する登録は、DPoP と mTLS の登録のステップと同じに、400 の `invalid_client_metadata` で断ります。
応答には `Cache-Control: no-store` と `Pragma: no-cache` を付け、クライアントは保存しません。
値を既定値に置き換えて、登録を続けることはしません。
1 つの登録で 2 つ以上の値が規則に反するときは、`post_logout_redirect_uris`、バックチャネルの値、フロントチャネルの値の順に確かめ、最初に見つかった誤りを返します。

`redirect_uris` の規則とフロントチャネルのオリジンの規則を合わせると、`frontchannel_logout_uri` が `http` になれるのは、機密クライアントが、ループバックのホストの `http` の `redirect_uris` を登録したときだけです。
動的クライアント登録は、ループバックでないホストの `http` の `redirect_uris` を受け付けないからです。

計画では、`backchannel_logout_uri` について、絶対 URI でフラグメントがないことだけを確かめる予定でした。
実装では、フロントチャネルと同じに、スキームを `https` に限り、`http` を機密クライアントにだけ認めることも足しました。
OP がログアウトトークンを送る先の規則（`isAllowedBackchannelLogoutUri()`）は、登録のときには当てず、送る前にだけ当てます。
そのため、機密クライアントの `http` の URI や、プライベートアドレスの URI、userinfo を含む URI も登録できます。
登録のときにもこの規則を当てるかは、「判断してほしいこと」で尋ねています。

静的なクライアントの値は、データベースに登録するときに確かめません。
いまの OP は、静的なクライアントの `redirect_uris` も、登録のときではなく、認可リクエストでクライアントを引いたとき（`endpoints/authorize/steps/resolve-client.ts`）に確かめています。
ログアウトの URI は、使うときに、OP のオリジンでスクリプトが動く URI と、送る先の規則に反する URI だけを止めます。
どこで何を止めるかは、「判断してほしいこと」の最後の項目に挙げました。

## 根拠

実装するのは、動的クライアント登録で受け取ったログアウトの URI を確かめる 3 つのステップです。
これを決めるには、次の 4 つを仕様で確かめる必要がありました。

1. フロントチャネルのログアウトの URI が満たすべき形
2. バックチャネルのログアウトの URI が満たすべき形
3. `post_logout_redirect_uris` の形と、3 つの URI に `http` を認める条件
4. 規則に反する登録への応答

**なぜこの条文を引くか**：フロントチャネルのログアウトの URI の形は、Front-Channel Logout 1.0 §2 の最初の 2 つの段落が定めています。

> RPs supporting HTTP-based logout register a logout URI with the OP as
> part of their client registration.  The domain, port, and scheme of
> this URL MUST be the same as that of a registered Redirection URI
> value.
>
> The logout URI MUST be an absolute URI as defined by Section 4.3 of
> [RFC3986].  The logout URI MAY include an
> "application/x-www-form-urlencoded" formatted query component, per
> Section 3.4 of [RFC3986], which MUST be retained when adding
> additional query parameters.  The logout URI MUST NOT include a
> fragment component.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：ログアウトの URI のドメイン、ポート、スキームは、登録された Redirection URI のどれかと同じでなければなりません（MUST）。
URI は絶対 URI でなければならず（MUST）、フラグメントを含んではなりません（MUST NOT）。
どれも MUST なので、登録のときに確かめ、満たさない値を断ります。
クエリを持ってよいこと（MAY）と、パラメータを足すときにクエリを残すこと（MUST）は、iframe の URI を組み立てるときの定めです。
組み立てる `buildFrontChannelLogoutUri()` が登録されたクエリを残すので、登録のときに確かめることはありません。

**なぜこの条文を引くか**：同じ §2 の `frontchannel_logout_uri` の定義が、スキームを定めています。
`http` を認める条件を確かめるために引きます。

> frontchannel_logout_uri
>
> OPTIONAL.  RP URL that will cause the RP to log itself out when
> rendered in an iframe by the OP.  This URL SHOULD use the "https"
> scheme and MAY contain port, path, and query parameter components;
> however, it MAY use the "http" scheme, provided that the Client
> Type is "confidential", as defined in Section 2.1 of OAuth 2.0
> [RFC6749], and provided the OP allows the use of "http" RP URIs.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：`https` を使うべきで（SHOULD）、`http` を使ってよい（MAY）のは、クライアントの種別が機密（confidential）で、かつ OP が `http` の RP の URI を認めるときです。
パブリッククライアントの `http` は、この条件の外にあります。
OP が `http` を認めるかどうかは、OP に任されています。
実装では、機密クライアントの `http` を認め、`isRegistrableFrontChannelLogoutUri()` の `allowHttp` に、クライアントが機密クライアントかどうかを渡しました。

**なぜこの条文を引くか**：バックチャネルのログアウトの URI の形は、Back-Channel Logout 1.0 §2.2 が定めています。
最初の 2 つの段落が形を、後半の `backchannel_logout_uri` の定義がスキームを定めているので、そこまでを続けて引きます。

> Relying Parties supporting back-channel-based logout register a
> back-channel logout URI with the OP as part of their client registration.
>
> The back-channel logout URI MUST be an absolute URI as defined by
> Section 4.3 of [RFC3986].  The back-channel logout URI MAY include an
> "application/x-www-form-urlencoded" formatted query component, per
> Section 3.4 of [RFC3986], which MUST be retained when adding
> additional query parameters.  The back-channel logout URI MUST NOT
> include a fragment component.
>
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
> — OIDC Back-Channel Logout 1.0 §2.2

**この条文から決まること**：バックチャネルのログアウトの URI は、絶対 URI でなければならず（MUST）、フラグメントを含んではなりません（MUST NOT）。
フロントチャネルと違い、ドメインなどを `redirect_uris` と揃える定めはありません。
`http` の条件は、フロントチャネルと同じです。
実装でも、フロントチャネルと同じに、`http` を機密クライアントの登録にだけ認めました。
OP が logout token を送る先を、開発用の設定 `allowInsecureClientJwksUri` を有効にしない限り `https` の公開されたホストに限ることは、[ログアウトリクエストの送り方](../../backchannel-logout/logout-request-delivery/) のケースで決まっています。
その規則を登録のときにも当てて、機密クライアントの `http` の URI やプライベートアドレスの URI を断るかどうかは、まだ決めていません。

**なぜこの条文を引くか**：`post_logout_redirect_uris` の形は、RP-Initiated Logout 1.0 §3.1 が定めています。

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

**この条文から決まること**：値は URL の配列です。
`http` の条件は、フロントチャネルとバックチャネルと同じです。
フロントチャネルやバックチャネルと違い、絶対 URI であることやフラグメントを含まないことを、MUST では定めていません。
実装では、`redirect_uris` と同じ規則（core の `validateRegisteredRedirectUris()`）を当てました。
この規則は、`http` をループバックのホストに限りますが、クライアントの種別は見ません。
そのため、パブリッククライアントがループバックの `http` の戻り先を登録すると、受け付けます。
これは、`http` を機密クライアントに限る条文の条件から外れ、`https` を使うべき（SHOULD）という定めにも従いません。
この違いを残すか、機密クライアントに限るかを、「判断してほしいこと」で尋ねています。

**なぜこの条文を引くか**：規則に反する登録への応答は、動的クライアント登録を定める RFC 7591 の §2 が、拒むしかたを 2 つ認めています。

> The authorization server MAY reject any
> requested client metadata values by replacing requested values with
> suitable defaults as described in Section 3.2.1 or by returning an
> error response as described in Section 3.2.2.
>
> — RFC 7591 §2

**この条文から決まること**：認可サーバーは、求められたメタデータの値を、既定値に置き換えるか、エラーレスポンスを返すかで拒んでよい（MAY）とされています。
どちらにするかは、OP に任されています。
実装では、いまの登録エンドポイントが `redirect_uris`、`dpop_bound_access_tokens`、mTLS のメタデータを拒むときと同じに、エラーレスポンスを返します。
既定値に置き換えると、クライアントはログアウトの URI のないものとして登録され、RP が登録の応答を読み比べない限り、通知が届かない理由に気付けないからです。

**なぜこの条文を引くか**：エラーレスポンスで返すエラーコードは、同じ RFC の §3.2.2 から選びます。
URI の誤りに使えそうなコードが 2 つあるので、続けて引きます。

> invalid_redirect_uri
>
> The value of one or more redirection URIs is invalid.
>
> invalid_client_metadata
>
> The value of one of the client metadata fields is invalid and the
> server has rejected this request.  Note that an authorization
> server MAY choose to substitute a valid value for any requested
> parameter of a client's metadata.
>
> — RFC 7591 §3.2.2

**この条文から決まること**：`invalid_redirect_uri` は、リダイレクト URI の値が正しくないときのコードです。
RFC 7591 のリダイレクト URI は `redirect_uris` のことと読み、ログアウトの 3 つの URI は、それとは別のクライアントメタデータとして `invalid_client_metadata` を返します。
応答は、DPoP と mTLS の登録のステップと同じ 400 の JSON にしました。

引いた条文を合わせて読むと、絶対 URI であること、フラグメントを含まないこと、フロントチャネルのオリジンを `redirect_uris` と揃えることには、選ぶ余地がありません。
`http` を認める範囲と、拒むときに既定値に置き換えるかエラーを返すかは、条文が OP に任せています。
実装では、その 2 点を、いまの登録エンドポイントの扱いに合わせて決めました。
ただし、`backchannel_logout_uri` の登録に、OP が送る先の規則も当てて、機密クライアントの `http` の URI やプライベートアドレスの URI を断るかは、まだ決めていません。
そこを選ぶ余地と見るなら、選ぶ必要があるケースに分けます。

## 確かめ方

`tests` 欄のテストが、登録のときに断る値と、受け付ける値を確かめます。
Hono のステップのテストは、どれもアプリに `POST /register` を送り、登録エンドポイントを通して確かめます。

- `validate-post-logout-redirect-uris.test.ts`：`https` の URI とループバックのホストの `http` の URI を受け付けること、空の配列を受け付けること、文字列、数を含む配列、相対 URI、フラグメントのある URI、`javascript:` の URI、ループバックでないホストの `http` の URI、`null` を、キャッシュを禁止した 400 の `invalid_client_metadata` で断り、何も保存しないことを確かめます。`customClientMetadata` が入れた値を確かめることも見ます。
- `validate-frontchannel-logout-metadata.test.ts`：`redirect_uris` のどれかと同じオリジンの URI を受け付けること、数、`null`、空の文字列、相対 URI、フラグメントのある URI、空のフラグメントの URI、ほかのホストやポートやスキームの URI、`javascript` の URI を断ること、`http` を機密クライアントにだけ認めること、`frontchannel_logout_session_required` が真偽値でないときに断り、省略すると `false` を登録することを確かめます。
- `validate-backchannel-logout-metadata.test.ts`：数、`null`、空の文字列、相対 URI、フラグメントのある URI、空のフラグメントの URI、`https` と `http` のほかのスキームの URI、`javascript` の URI を断ること、`http` を機密クライアントにだけ、`allowInsecureClientJwksUri` によらず認めること、`localhost`、プライベートアドレス、userinfo を含む `https` の URI を登録し、送る先の規則を送るときに任せること、`backchannel_logout_session_required` が真偽値でないときに断り、省略すると `false` を登録することを確かめます。
- 2 つ以上の値が規則に反するときの順は、`should answer an invalid post_logout_redirect_uris first` と `should answer an invalid backchannel_logout_uri first` が確かめます。
- `features/frontchannel-logout/logout-uri.test.ts`（Hono と Next.js）：`isRegistrableFrontChannelLogoutUri()` が、`redirect_uris` と同じオリジンの URI を受け付けること、ほかのホストやポートの URI と、相対 URI と、フラグメントのある URI を断ること、`allowHttp` が `true` のときだけ `http` を受け付けることを確かめます。
- Next.js の雛形では、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts` が、3 つの値の断る例と受け付ける例の一部を、同じ登録エンドポイントで確かめます。

静的なクライアントの値を使うときの確かめは、このケースのテストではなく、[フロントチャネルでログアウトを知らせる](../../frontchannel-logout/) と [バックチャネルでログアウトを知らせる](../../backchannel-logout/) の記録にあるテストが確かめます。

OIDF Conformance Suite には、このケースを確かめる検査がありません。
ログアウトの計画の検査は、正しい形の URI しか登録しません。
また、このリポジトリの実行は、ログアウトの計画を `client_registration=static_client` で走らせ（`tests/conformance/scripts/create-op-config.mjs` の `logoutTestPlanFor()`）、URI を静的なクライアントに書くので、動的クライアント登録のステップを通りません。
動的クライアント登録の計画（`client_registration=dynamic_client`）なら、Suite は、`post_logout_redirect_uris` をどの検査でも、`frontchannel_logout_uri` と `frontchannel_logout_session_required: true` をフロントチャネルの検査で、`backchannel_logout_uri` と `backchannel_logout_session_required: true` をバックチャネルの検査で、登録のリクエストに入れます。
その計画は、このリポジトリでは走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`isRegistrableFrontChannelLogoutUri()` を `packages/experimental` から `frontchannel-logout` の `logout-uri.ts` へ移したので、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
