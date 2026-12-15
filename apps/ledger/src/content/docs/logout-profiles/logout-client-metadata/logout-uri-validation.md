---
title: "登録するログアウトの URI を確かめる"
description: 動的クライアント登録で post_logout_redirect_uris とフロントチャネル・バックチャネルのログアウトの URI を受け付けるときに、OP がどの値を断るかを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC Back-Channel Logout 1.0 §2.2
  - OIDC RP-Initiated Logout 1.0 §3.1
  - RFC 7591 §2
  - RFC 7591 §3.2.2
focus: [register]
---

## このページを読む目的

動的クライアント登録でログアウトの URI を受け付けるときに、OP がどの値を断るかを、仕様の条文から辿るためのページです。
仕様が MUST で決めている部分と、OP に任せている部分を分けて書きました。
値をどこに持つかを決める [ログアウトのメタデータの置き場所](../client-metadata-location/) を先に読むと、どのステップの話かが分かります。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、人の合意を待たずに実装します。
動的クライアント登録でログアウトの URI を受け付けることは、[ログアウトのメタデータの置き場所](../client-metadata-location/) のケースで決まりました（2026-12-15 に会話で問い 3 の案 A が選ばれた）。
次の点を確かめてください。

- フロントチャネルとバックチャネルのログアウトの URI が、絶対 URI で、フラグメントを持たないことと、フロントチャネルのログアウトの URI のスキーム・ホスト・ポートが、登録する `redirect_uris` のどれかと同じであることは、仕様が決めていて選ぶ余地がない、という見立てでよいか。
- 仕様が OP に任せている次の 2 点を、「したこと」の形で決めてよいか。選ぶ余地があると見るなら、選ぶ必要があるケースに分けます。
  - `http` を認める範囲：`post_logout_redirect_uris` は `redirect_uris` と同じにループバックのホストだけ（パブリッククライアントも含む）、`frontchannel_logout_uri` は機密クライアントだけ。
  - 規則に反する登録を、既定値に置き換えずに、400 の `invalid_client_metadata` で断ること。
- 静的なクライアント（設定やデータベースに登録したクライアント）の値を、登録のときに確かめない形でよいか。使うときに確かめるかどうかは、設計ではまだ決めていません。
- `backchannel_logout_uri` の登録で、絶対 URI であることとフラグメントがないことだけを確かめる形でよいか。OP が logout token を送る先の規則（`https` の公開されたホストだけ）も登録のときに当てて断るかは、まだ決めていません。

## いま見ているところ

図の「クライアントを登録する」の箱のうち、`POST /register`（動的クライアント登録）で受け取ったログアウトの URI を確かめるところです。
親の方針 [ログアウトのメタデータをクライアントに持たせる](../) の「実装」で示した、機能ごとの 3 つの登録のステップ（`registerPostLogoutRedirectUris()`、`registerFrontchannelLogoutMetadata()`、`registerBackchannelLogoutMetadata()`）から出てきた検討です。
どのステップも、登録のメタデータからその機能の値を取り出し、確かめてから、登録するクライアントのメタデータに入れます。

値をどこに持つかは [ログアウトのメタデータの置き場所](../client-metadata-location/) が決め、このページは値の形だけを決めます。
OP が logout token を送る先の規則は、[ログアウトリクエストの送り方](../../backchannel-logout/logout-request-delivery/) のケースが決めます。
そのケースでは、2026-12-15 に会話で問い 7 の案 A が選ばれ、`jwks_uri` と同じ規則で、`https` の公開されたホストにだけ送ることになりました。

## したこと

OP の振る舞いは、まだ実装していません。
フロントチャネルの URI の判定に使う純関数 `isRegistrableFrontChannelLogoutUri()` だけを、`packages/experimental/src/frontchannel-logout/logout-uri.ts` に先に置きました。

動的クライアント登録で、値を次のように確かめて受け付ける計画です。

- `post_logout_redirect_uris`（機能 `rp-initiated-logout`）：文字列の配列で、どの要素も `redirect_uris` と同じ規則に通ること。規則は core の `validateRegisteredRedirectUris()` のもので、フラグメントがないこと、スキームがあること、`javascript:` などの危険なスキームでないこと、`http` ならホストがループバックアドレスであることを確かめます。
- `frontchannel_logout_uri`（機能 `frontchannel-logout`）：文字列で、絶対 URI で、フラグメントがなく、スキーム・ホスト・ポートが、登録する `redirect_uris` のどれかと同じであること。スキームは `https` で、`http` は機密クライアントにだけ認めます。判定には `isRegistrableFrontChannelLogoutUri()` を使います。
- `backchannel_logout_uri`（機能 `backchannel-logout`）：文字列で、絶対 URI で、フラグメントがないこと。
- `frontchannel_logout_session_required` と `backchannel_logout_session_required`：真偽値でなければ断り、省略すれば `false` として登録します。設計では決めておらず、DPoP の `dpop_bound_access_tokens` の登録と同じ形を提案します。

規則に反する登録は、DPoP と mTLS の登録のステップと同じに、400 の `invalid_client_metadata` で断ります。
値を既定値に置き換えて、登録を続けることはしません。

`redirect_uris` の規則とフロントチャネルのオリジンの規則を合わせると、`frontchannel_logout_uri` が `http` になれるのは、機密クライアントが、ループバックのホストの `http` の `redirect_uris` を登録したときだけです。
動的クライアント登録は、ループバックでないホストの `http` の `redirect_uris` を受け付けないからです。

静的なクライアントの値は、データベースに登録するときに確かめません。
いまの OP は、静的なクライアントの `redirect_uris` を、登録のときではなく、認可リクエストでクライアントを引いたとき（`endpoints/authorize/steps/resolve-client.ts`）に確かめています。
ログアウトの URI を、使うときに同じように確かめるかどうかは、設計ではまだ決めていません。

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
この記録では、機密クライアントの `http` を認め、`isRegistrableFrontChannelLogoutUri()` の `allowHttp` に、クライアントが機密クライアントかどうかを渡します。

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
OP が logout token を送る先を、開発用の設定 `allowInsecureClientJwksUri` を有効にしない限り `https` の公開されたホストに限ることは、[ログアウトリクエストの送り方](../../backchannel-logout/logout-request-delivery/) のケースで決まっています。
その規則を登録のときにも当てて、`http` やプライベートアドレスの URI を断るかどうかは、まだ決めていません。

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
設計では、`redirect_uris` と同じ規則（core の `validateRegisteredRedirectUris()`）を当てます。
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
この記録では、いまの登録エンドポイントが `redirect_uris`、`dpop_bound_access_tokens`、mTLS のメタデータを拒むときと同じに、エラーレスポンスを返します。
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
応答は、DPoP と mTLS の登録のステップと同じ 400 の JSON にします。

引いた条文を合わせて読むと、絶対 URI であること、フラグメントを含まないこと、フロントチャネルのオリジンを `redirect_uris` と揃えることには、選ぶ余地がありません。
`http` を認める範囲と、拒むときに既定値に置き換えるかエラーを返すかは、条文が OP に任せています。
この記録では、その 2 点を、いまの登録エンドポイントの扱いに合わせて決めました。
ただし、`backchannel_logout_uri` の `http` を登録のときに断るかは、まだ決めていません。
そこを選ぶ余地と見るなら、選ぶ必要があるケースに分けます。

## 確かめ方

`isRegistrableFrontChannelLogoutUri()` のテストのほかは、まだテストがありません。
次のテストを書く計画です。

- `apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.test.ts`：`https` の URI の配列を `client.metadata` に入れること、省略したときに何も足さないこと、配列でない値、文字列でない要素、フラグメントのある URI、ループバックでないホストの `http` の URI を、400 の `invalid_client_metadata` で断ること、ループバックのホストの `http` を受け付けることを確かめます。
- `apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.test.ts`：登録する `redirect_uris` と同じオリジンの URI を受け付けること、ほかのホストやポートの URI、相対 URI、フラグメントのある URI を断ること、`http` を機密クライアントにだけ認めること、`frontchannel_logout_session_required` が真偽値でないときに断り、省略すると `false` を登録することを確かめます。
- `apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts`：相対 URI とフラグメントのある URI を断ること、`backchannel_logout_session_required` が真偽値でないときに断ることを確かめます。送る先の規則を登録のときにも当てると決めたら、`https` と送る先のアドレスの検査も足します。
- `apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.test.ts`：規則に反するログアウトの URI の登録に 400 の `invalid_client_metadata` を返すことと、受け付けた値を 201 の応答に返すことを確かめます。
- Next.js の雛形（`apps/nextjs/src/app/_oidc-provider` と `apps/nextjs/src/app/(dynamic-client-registration)/register`）にも、同じテストを置きます。

先に置いた純関数には、テストがあります。
`packages/experimental/src/frontchannel-logout/logout-uri.test.ts` の `isRegistrableFrontChannelLogoutUri` のテストが、`redirect_uris` と同じオリジンの URI を受け付けること、ほかのホストやポートの URI と、相対 URI と、フラグメントのある URI を断ること、`allowHttp` が `true` のときだけ `http` を受け付けることを確かめています。

OIDF Conformance Suite には、このケースを確かめる検査がありません。
ログアウトの計画の検査は、正しい形の URI しか登録しません。
また、このリポジトリの実行は、ログアウトの計画を `client_registration=static_client` で走らせ（`tests/conformance/scripts/create-op-config.mjs` の `logoutTestPlanFor()`）、URI を静的なクライアントに書くので、動的クライアント登録のステップを通りません。
動的クライアント登録の計画（`client_registration=dynamic_client`）なら、Suite は、`post_logout_redirect_uris` をどの検査でも、`frontchannel_logout_uri` と `frontchannel_logout_session_required: true` をフロントチャネルの検査で、`backchannel_logout_uri` と `backchannel_logout_session_required: true` をバックチャネルの検査で、登録のリクエストに入れます。
その計画は、このリポジトリでは走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、記録を足した。
