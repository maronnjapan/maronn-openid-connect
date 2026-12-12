---
title: "トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く"
description: WAG のトークンリクエストを、クライアント認証の前と後の二つのブロックで受け、アサーションの typ で jwt-bearer を振り分ける実装。
status: implemented
focus: [dispatch, authenticate, dispatchAuth, route, others]
prs: [304]
---

## このページを読む目的

WAG のトークンリクエストが、トークンエンドポイントのどこでパイプラインに入るかを読むページです。
クライアント認証のないリクエストと、クライアントの資格情報を送ったリクエストを、どのブロックが受けるかを、パイプラインのコードで示します。
同じ jwt-bearer グラントを使う `id-jag` の機能と、どう分けるかも、ここで示します。
次の [方針 2](../verify-assertion/) からは、ここで置いたブロックが呼ぶ引き換えの関数の中身を読みます。

## 判断してほしいこと

- WAG のブロックを、クライアント認証の前と後の 2 か所に置き、資格情報の検証は「クライアントを認証する」のステップだけが行う形でよいか。
- 2 つ目のブロックを、DPoP proof の検証とグラントタイプの検証より前に置くので、WAG のリクエストでは DPoP proof を検証せず、クライアントが登録したグラントタイプも確かめないことでよいか。
- 2 つ目のブロックを、mTLS の機能が証明書への束縛を決めるブロックよりも前に置くので、証明書束縛を登録したクライアントが送った WAG でも、証明書を求めず、トークンを証明書に束縛しないことでよいか。この並びは、mTLS の対応（PR #305）に main を取り込んだときに決めました。

細かな振る舞いの判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の上半分を扱います。
「トークンリクエストを解析する」の後に置いた 1 つ目の WAG のブロック、資格情報を送ったリクエストが通る「クライアントを認証する」、その後に置いた 2 つ目の WAG のブロックです。
2 つのブロックの先の、アサーションの `typ` で振り分ける分かれ道と、ほかの `typ` を渡す「後ろのブロックへ渡す」も、ここで扱います。
`oauth-wag+jwt` のアサーションを検証する「登録を照合する」から先は、方針 2 から 5 が扱います。

## 実装

### トークンエンドポイントのパイプラインに、2 つのブロックを足す

トークンエンドポイントの処理は、`token()` に上から順に並んでいます。
足した 2 つのブロックの前後を抜き出すと、次のようになります。

```ts title="apps/hono/src/oidc-provider/endpoints/token/pipeline.ts（抜粋）"
async function token(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    // [dispatch-wag-draft-02] (feature: wag-draft-02) jwt-bearer グラントで Workload Authorization Grant を引き換える — WAG draft-02 §5 / §6.1 / RFC 7523 §2.1
    const wagDraft02Redemption = await redeemWagDraft02(deps, params, authorization);
    if (wagDraft02Redemption) return wagDraft02Redemption;

    // [require-dpop-nonce] (feature: dpop) DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const dpopNonceCheckedAt = await requireTokenDpopNonce(deps, dpopProofOf(request), responseHeaders);

    // [authenticate-mtls-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsTokenClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — OAuth 2.1 §2.3 / OIDC Core 1.0 §9
    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    // [dispatch-authenticated-wag-draft-02] (feature: wag-draft-02) クライアントを認証したリクエストの Workload Authorization Grant を引き換える — WAG draft-02 §5 / RFC 7523 §3.1
    const authenticatedWagDraft02Redemption = await redeemAuthenticatedWagDraft02(deps, params);
    if (authenticatedWagDraft02Redemption) return authenticatedWagDraft02Redemption;

    // [validate-certificate-grant-binding] (feature: mtls) リフレッシュトークンを束縛した証明書を確かめる — RFC 8705 §4
    await validateCertificateGrantBinding(deps, mtlsRequestOf(request), params, authenticatedClientId);

    // [bind-client-certificate] (feature: mtls) クライアント証明書を確かめ、トークンを束縛する証明書を決める — RFC 8705 §3 / §3.1 / §3.4 / §4
    const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);

    // [verify-dpop-proof] (feature: dpop) DPoP proof を検証し、トークンを束縛する鍵を決める — RFC 9449 §4.3 / §5 / §5.2
    const { dpopJkt, dpopTokenBinding } = await verifyDpopTokenRequest(deps, dpopProofOf(request), tokenClient, dpopNonceCheckedAt);
```

1 つ目のブロック `[dispatch-wag-draft-02]` は、`[parse-request]` の直後、`[authenticate-client]` より前にあります。
WAG のトークンリクエストを定める draft-02 §5 は、クライアント認証を求めていません。

> An Agent
> MAY make the token request without client authentication ([RFC7523],
> Section 3.1), and this specification attaches no meaning to
> client_id.  An Authorization Server MUST NOT require a client
> registration per Agent.
>
> — WAG draft-02 §5

クライアント認証の後にしかブロックを置かないと、`[authenticate-client]` が資格情報のないリクエストを拒否するので、Agent ごとにクライアントを登録させることになります。

2 つ目のブロック `[dispatch-authenticated-wag-draft-02]` は、`[authenticate-client]` のすぐ後にあります。
資格情報を送ったリクエストの扱いは、jwt-bearer グラントの処理を定める RFC 7523 §3.1 にあります。

> JWT authorization grants may be used with or without client
> authentication or identification.  Whether or not client
> authentication is needed in conjunction with a JWT authorization
> grant, as well as the supported types of client authentication, are
> policy decisions at the discretion of the authorization server.
> However, if client credentials are present in the request, the
> authorization server MUST validate them.
>
> — RFC 7523 §3.1

リクエストがクライアントの資格情報を送ったときは、認可サーバーはそれを検証しなければなりません。
その検証は、ほかのグラントと同じ `[authenticate-client]` に任せ、認証を通ったリクエストの WAG を、このブロックが引き換えます。

はじめは、1 つ目のブロックの中から `authenticateTokenClient()` を呼んで資格情報を検証する形にしていました。
クライアントの認証を 2 つのブロックが行うことになり、地図が、認証の失敗を `[authenticate-client]` ではなく WAG のブロックのものとして読んだので、認証は `[authenticate-client]` だけが行う形に直しました。

2 つ目のブロックは `[verify-dpop-proof]` と `[validate-grant-type]` より前にあるので、DPoP proof を検証せず、クライアントが登録したグラントタイプも確かめません。
WAG で発行するトークンは、DPoP の鍵に束縛しない Bearer で、グラントタイプの登録を確かめると、Agent ごとの登録を求めることになるからです。
`dpop` の機能があり、リクエストが `DPoP` ヘッダーとクライアントの資格情報の両方を送ったときは、`[authenticate-client]` より前にある `[require-dpop-nonce]` が、ヘッダーの形と nonce を確かめます。

抜粋にある `mtls` の機能の 3 つのブロックは、この対応のものではありません。
mTLS の対応（PR #305）が足したブロックで、その PR にこの対応の入った main を取り込んだときに、いまの並びになりました。
`[authenticate-mtls-client]` は、クライアント証明書でクライアントを認証するブロックで、結果を `[authenticate-client]` に渡します。
このブロックは 1 つ目の WAG のブロックより後ろにあります。
1 つ目の WAG のブロックが資格情報と見なすのは、`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion` の 3 つで、クライアント証明書は含みません。
そのため、`client_id` とクライアント証明書だけを送った WAG のリクエストには、証明書を登録と照らさずに、1 つ目のブロックが応答します。
この扱いでよいかは、mTLS の対応のケース [mTLS で認証するクライアントが、クライアント証明書と一緒に WAG を送ったとき](../../self-signed-tls-client-auth/match-registered-certificate/workload-authorization-grant-with-client-certificate/) で、人の合意を待っています。

`[validate-certificate-grant-binding]` と `[bind-client-certificate]` は、リフレッシュトークンとアクセストークンをクライアント証明書に束縛するブロックです。
2 つ目の WAG のブロックは、main と同じく `[authenticate-client]` のすぐ後に残し、この 2 つのブロックをその後ろにしました。
そのため、証明書束縛（`tls_client_certificate_bound_access_tokens`）を登録したクライアントが資格情報と一緒に WAG を送ったときも、証明書を求めず、発行するトークンを証明書に束縛しません。
WAG のアクセストークンが表すのは Agent で、認証したクライアントの登録を読まない、というこのページの決め方に合わせたものです。
逆の順にすると、証明書束縛を登録したクライアントが送った WAG だけが、証明書が無いと拒否され、資格情報を送らないリクエストと答えが分かれます。

WAG のブロックは、どちらも、送信者制約のないトークンの発行を断るブロック `[require-sender-constraint]`（mTLS の対応と同じ PR #305 が足した）より前で応答します。
設定 `requireSenderConstrainedAccessTokens` を `true` にした OP では、WAG の引き換えの関数が同じ設定を読み、WAG を 400 の `invalid_request` で拒否します。
その振る舞いは、ケース [送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](../../fapi-2-0-foundation/sender-constrained-access-tokens/unbound-request-when-sender-constraint-required/) が決めています。

パイプラインのステップの並びは、エンドポイントの定義にも足しました。
地図と CLI は、この並びでステップの順を読みます。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/token/endpoint.ts（PR #304 の差分）"
   steps: [
     'parse-request',
+    'dispatch-wag-draft-02',
     'require-dpop-nonce',
     'authenticate-client',
+    'dispatch-authenticated-wag-draft-02',
     'verify-dpop-proof',
     'validate-dpop-grant-binding',
     'dispatch-client-credentials',
```

Next.js の `apps/nextjs/src/app/token/route.ts` にも、同じ 2 つのブロックを同じ場所に足しました。

### 1 つ目のブロックは、資格情報を送らないリクエストにだけ応答する

1 つ目のブロックのステップは、`grant_type` が jwt-bearer で、クライアントの資格情報を送っていないリクエストにだけ応答します。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.ts（抜粋）"
export async function redeemWagDraft02(
  deps: RedeemWagDraft02Dependencies,
  params: TokenRequestBody,
  authorization: string,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== WAG_DRAFT_02_GRANT_TYPE) return undefined;

  // クライアントの資格情報を送ったリクエストは、クライアントの認証のブロックへ進める（RFC 7523 §3.1 の MUST）。
  // `client_id` だけのリクエストは、資格情報を送っていないので、ここで応答する。
  if (presentsClientCredentials(params, authorization)) return undefined;

  return redeemPresentedWagDraft02(deps, params);
}

function presentsClientCredentials(params: TokenRequestBody, authorization: string): boolean {
  return /^basic(\s|$)/i.test(authorization) || Boolean(params.client_secret) || Boolean(params.client_assertion);
}
```

`undefined` を返すと、パイプラインは次のブロックへ進みます。
資格情報は、`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion` のどれかです。
`client_id` だけは資格情報に数えないので、`client_id` を付けただけのリクエストも、ここで引き換えます。
上に引いた §5 のとおり、WAG は `client_id` に意味を持たせないからです。

### 2 つ目のブロックは、認証を通ったリクエストに応答する

2 つ目のブロックのステップは、`grant_type` だけを確かめて、同じ引き換えの関数を呼びます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.ts（抜粋）"
export async function redeemAuthenticatedWagDraft02(
  deps: RedeemWagDraft02Dependencies,
  params: TokenRequestBody,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== WAG_DRAFT_02_GRANT_TYPE) return undefined;

  return redeemPresentedWagDraft02(deps, params);
}
```

ここに届く WAG のリクエストは、資格情報を送り、`[authenticate-client]` を通ったものだけです。
資格情報が正しくないリクエストは、`[authenticate-client]` が 401 の `invalid_client` で拒否しているので、ここには届きません。
認証したクライアントは、引数に取らず、読みません。
アクセストークンが表すのは Agent で、認証したクライアントではないからです。

2 つのステップが呼ぶ `redeemPresentedWagDraft02()` は、`features/wag-draft-02/redemption.ts` にあります。
どちらのブロックから呼んでも、検証することと、発行するアクセストークンは同じです。
その中身は、方針 2 から 5 で順に読みます。

### jwt-bearer を、アサーションの typ で振り分ける

jwt-bearer グラントは、`id-jag` の機能も使います。
そこで、`redeemPresentedWagDraft02()` は、最初にリクエストを読む関数で、アサーションの JOSE ヘッダーの `typ` を確かめます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（readWagDraft02Request）"
function readWagDraft02Request(
  params: TokenRequestBody,
): { wagRequest: ParsedWagDraft02Params; assertion: DecodedWagDraft02Assertion } | undefined {
  try {
    const wagRequest = parseWagDraft02Params(params);
    return { wagRequest, assertion: decodeWagDraft02Assertion(wagRequest.assertion) };
  } catch (error) {
    const answeredByAnotherFeature = features.some(
      (feature) => feature.id !== wagDraft02.id && (feature.token?.grants ?? []).includes(WAG_DRAFT_02_GRANT_TYPE),
    );
    if (error instanceof WagDraft02Error && answeredByAnotherFeature) return undefined;
    throw error;
  }
}
```

experimental の `parseWagDraft02Params()` は、`assertion` がないリクエストを `invalid_request` で拒否します。
`decodeWagDraft02Assertion()` は、アサーションをコンパクト形式の JWS として読み、`typ` が `oauth-wag+jwt` でなければ `invalid_grant` で拒否します。
そうしなければならないことは、発行者の鍵と登録の照合を定める draft-02 §6.1 の一文の、最初の MUST です。

> The Authorization Server
> MUST reject an assertion whose typ header is not oauth-wag+jwt
> (Section 5.1), comparing as described in [RFC7515], Section 4.1.9,
> MUST reject an assertion that matches no registration, MUST verify
> the signature only under a key configured or retrieved for the
> matched registration's issuer identifier - never under key material
> or key locations carried in the assertion ([RFC8725], Section 3.8 and
> [RFC8725], Section 3.10) - and MUST interpret sub and jti only within
> the scope of the matched registration.
>
> — WAG draft-02 §6.1

この文が名指す RFC 7515 §4.1.9 は、`typ` の値の大文字と小文字と、`application/` の接頭辞の扱いを、次のように定めています。

> Per RFC 2045 [RFC2045], all media type values, subtype values, and
> parameter names are case insensitive.  However, parameter values are
> case sensitive unless otherwise specified for the specific parameter.
>
> — RFC 7515 §4.1.9

> A recipient using the media type value MUST treat it as if
> "application/" were prepended to any "typ" value not containing a
> '/'.
>
> — RFC 7515 §4.1.9

そこで、`typ` は、大文字と小文字を区別せず、`application/` の接頭辞を省いた形と同じに扱います。
ここではまだ署名を確かめていないので、読んだヘッダーは、どの機能が処理するかを決めるためにだけ使います。

読めなかったときは、有効にした機能の一覧（`features/enabled.ts`）に、jwt-bearer を受けるほかの機能があるかを見ます。
あれば `undefined` を返して後ろのブロックへ渡し、なければ拒否のエラーをそのまま投げます。
`id-jag` の機能が `token-exchange` の機能の有無を読むのと同じ読み方です。

### 機能のファイルを、2 つのアプリに同じ内容で置く

機能のコードは、`features/wag-draft-02/` の下に置きました。

- `feature.ts`：受け付けるグラントと、メタデータに載せる値（[方針 6](../feature-and-metadata/)）
- `config.ts`：登録の一覧と、鍵の取得（[方針 2](../verify-assertion/)）
- `redemption.ts`：引き換えの全体を持つ `redeemPresentedWagDraft02()` と、リクエストを読んで振り分ける `readWagDraft02Request()`
- `steps/dispatch-wag-draft-02.ts` と `steps/dispatch-authenticated-wag-draft-02.ts`：上の 2 つのステップ

これらのファイルは、apps/hono（`apps/hono/src/oidc-provider/features/wag-draft-02/`）と apps/nextjs（`apps/nextjs/src/app/_oidc-provider/features/wag-draft-02/`）で同じ内容です。
有効な機能の一覧にも足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/enabled.ts（PR #304 の差分）"
 import { idJag } from './id-jag/feature.js';
+import { wagDraft02 } from './wag-draft-02/feature.js';
 import { ciba } from './ciba/feature.js';
@@
   deviceAuthorizationGrant,
   idJag,
+  wagDraft02,
   ciba,
```

2 つのステップを別のファイルにしたのは、地図と CLI が、ステップの 1 つのファイルを 1 つのブロックとして読むからです。
1 つのステップの中で、認証の前か後かを引数で分ける形は採りませんでした。

## 検討事項

この方針の下にあるケースは 2 つです。

1. [クライアント認証のない WAG のトークンリクエスト](./request-without-client-authentication/)：上の「パイプラインに、2 つのブロックを足す」から出てきた検討です。資格情報のないリクエストを受け、送った資格情報は検証する、という振る舞いで、どちらも上に引いた §5 と RFC 7523 §3.1 が決めています。
2. [typ が oauth-wag+jwt でない jwt-bearer のアサーション](./jwt-bearer-routing/)：上の「jwt-bearer を、アサーションの typ で振り分ける」から出てきた検討です。WAG でないアサーションを拒否することは上に引いた §6.1 が決めていますが、`id-jag` と一緒に有効にしたときにどう分けるかは書いていないので、`typ` で振り分ける案に合意しました。

## 合意

人の確認はまだです。
ブロックの置き場所と、ファイルの分け方は、相談せずに決めました。
相談したのは、ケース 2 だけです。

## 経緯

- PR #304 で、2 つのブロックとステップのファイルを足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 2 から 4 から、このページを書き起こした。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、ブロックを置く場所と `typ` の確かめ方の説明に、それぞれが従う WAG draft-02 §5 と §6.1、RFC 7523 §3.1、RFC 7515 §4.1.9 の原文を足した。RFC 7515 の写しを `apps/ledger/specs/` に足した。実装は変えていない。
- 2026-12-12 に、mTLS の対応の PR #305 が、この対応の入った main を取り込んだ。2 つ目のブロックは `[authenticate-client]` のすぐ後に残し、`mtls` の機能のブロックをその後ろにした。パイプラインの抜粋をいまのファイルに合わせ、`mtls` のブロックとの並びと、設定 `requireSenderConstrainedAccessTokens` が `true` の OP では WAG を拒否することを書き足した。2 つのステップのコードは変えていない。
