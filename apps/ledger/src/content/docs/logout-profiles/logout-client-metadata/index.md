---
title: "ログアウトのメタデータをクライアントに持たせる"
description: post_logout_redirect_uris とフロントチャネル・バックチャネルのログアウトの URI を、値を使う機能が RegisteredClient のメンバーとして足し、動的クライアント登録でも機能ごとのステップで確かめて受け付け、これまでの設定と環境変数を消した実装。
status: implemented
focus: [ register ]
prs: [320]
---

## このページを読む目的

ログアウトに使う 5 つのクライアントメタデータを、OP がどこに持ち、どう読み、動的クライアント登録でどう受け付けるかを、実装したコードで確かめるためのページです。
5 つは、`post_logout_redirect_uris`、`frontchannel_logout_uri`、`frontchannel_logout_session_required`、`backchannel_logout_uri`、`backchannel_logout_session_required` です。
コードは、置き場所の問い（問い 3）で 2026-12-15 に選ばれた案 A の形です。
読んだ後は、置き場所を決めたケースと、登録のときに断る値を決めたケースへ進んでください。

## 判断してほしいこと

実装を終え、記録は人の確認を待っています。
次の点を確かめてください。

- 5 つの値を、値を使う機能の `config.ts` が `RegisteredClient` に足す形でよいか。すべてを `rp-initiated-logout` に置く形は採りませんでした。
- 値を読む関数を、DPoP の `dpopBoundAccessTokensOf()` と同じに、静的なクライアントのメンバーと、動的クライアント登録のクライアントの `registrationMetadata` の両方から読む形でよいか。URI を読む 2 つの関数は、空の文字列も、URI を登録していないものとして扱います。
- 動的クライアント登録の検査を、機能ごとの 3 つのステップに分け、`post_logout_redirect_uris`、バックチャネル、フロントチャネルの順に並べた形でよいか。計画ではフロントチャネルを先に置いていました。実装でバックチャネルを先にした理由は、「実装」に書きました。
- `frontchannel_logout_session_required` と `backchannel_logout_session_required` を、省略されれば `false` として登録し、登録の応答で返す形でよいか。2 つの機能を有効にした OP では、`POST /register` のどの 201 の応答にも、この 2 つの値が入ります。

5 つの値を `RegisteredClient` に置き、動的クライアント登録でも受け付け、これまでの設定と環境変数を消すことは、[ログアウトのメタデータの置き場所](./client-metadata-location/) のケースで決まりました。
2026-12-15 に会話で問い 3 として尋ね、案 A が選ばれています。
登録のときにどの値を断るかは、[登録するログアウトの URI を確かめる](./logout-uri-validation/) で確認を求めます。
そのケースには、人に尋ねている点が残っています。
`backchannel_logout_uri` の登録に、OP が送る先の規則も当てるかと、静的なクライアントの値を使うときにどこまで確かめるかです。

## いま見ているところ

図の「クライアントを登録する」の箱を扱います。
OP は、クライアントを 2 つの道で知ります。
1 つは、設定やデータベースに登録する静的なクライアントです。
apps/hono では、環境変数 `OIDC_CLIENTS_JSON` の値を、起動のときに `registerClient()` でデータベースに入れます。
もう 1 つは、`POST /register`（動的クライアント登録）で RP が登録するクライアントです。
この方針は、どちらの道でも、クライアントがログアウトのメタデータを持てるようにしました。

手前の [CLI で選べるログアウトの機能を分ける](../cli-features/) は、`rp-initiated-logout` に加えて、`frontchannel-logout`、`backchannel-logout`、`session-management` の 3 つの機能を足すと決めています（2026-12-15 に問い 1 で選ばれた案 A）。
このページは、その機能の単位を受けて、それぞれの値を、値を使う機能に置きました。

次の [登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) は、このページの関数でクライアントの `post_logout_redirect_uris` を読み、送られた値が一致しないときの振る舞いを決めます。
ログアウトのエンドポイントが、これまでの設定の代わりにこの関数を読む変更も、そのページで示します。
[バックチャネルでログアウトを知らせる](../backchannel-logout/) と [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は、セッションに記録したクライアントのログアウトの URI を、このページの関数で読みます。

## 実装

apps/hono に書いたコードは、Next.js の雛形（`apps/nextjs/src/app/_oidc-provider`）にも同じものを置きました。
違うのは、import のパスに `.js` を付けるかどうかだけです。
関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` にも書きました。

### 値を使う機能が、RegisteredClient にメンバーを足す

`RegisteredClient` の説明は、機能が自分のクライアントメタデータを、その機能のディレクトリから `declare module` で足すと決めています。

```ts title="apps/hono/src/oidc-provider/config.ts（RegisteredClient の説明の抜粋）"
 * A feature that reads client metadata of its own adds it to this interface
 * from its directory (`declare module '../../config.js'` in features/<id>/),
 * so removing the feature removes the field. registerClient() of the SQL and
 * key-value databases keeps such a field, as every member without a column of
 * its own, in the payload of the client (db/sql/clients.ts, db/kv/clients.ts).
```

その決まりに沿って、`rp-initiated-logout` の `config.ts` を、`postLogoutRedirectUris` を足すだけのファイルにしました。
これまでこのファイルにあった設定 `rpInitiatedLogoutConfig` は消しました（後の「これまでの設定と環境変数を消す」）。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/config.ts"
/**
 * The client metadata of RP-Initiated Logout 1.0, added to RegisteredClient
 * (config.ts).
 *
 * The feature has no setting of its own. A client lists the
 * post_logout_redirect_uri values it may send in postLogoutRedirectUris
 * below, or registers them as post_logout_redirect_uris through POST
 * /register (dynamic-client-registration,
 * steps/validate-post-logout-redirect-uris.ts). postLogoutRedirectUrisOf()
 * (client-metadata.ts) reads either. A requested URI is used only on an exact
 * string match for the client the id_token_hint verified for; everything else
 * falls back to the completed page (fail-closed).
 */
export {};

declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXTENSION (rp-initiated-logout): the post_logout_redirect_uris client
     * metadata (RP-Initiated Logout 1.0 §3.1). The post_logout_redirect_uri of
     * a logout request is used only when it equals one of these exactly; a
     * logout that sends another value is confirmed by the End-User first and
     * ends on the completed page. Omitted: no logout of the client is
     * redirected. The memory database keeps it with the client, the SQL and
     * key-value databases in the payload of the client. A client registered
     * through POST /register (dynamic-client-registration) has it as
     * post_logout_redirect_uris in registrationMetadata instead.
     */
    postLogoutRedirectUris?: string[];
  }
}
```

`config.ts` は値を export しなくなったので、ほかのファイルから import されません。
そこで、機能の入口の `feature.ts` が `import './config.js'` で読み込みます。
`mtls` や `ciba` など、`RegisteredClient` を拡張するほかの機能の `feature.ts` と同じ形です。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/feature.ts（差分の抜粋）"
 import { defineFeature } from '../feature.js';
+import './config.js';
 import { logoutPage } from './endpoints/logout/page.js';
```

`frontchannel-logout` の `config.ts` は `frontchannelLogoutUri` と `frontchannelLogoutSessionRequired` を、`backchannel-logout` の `config.ts` は `backchannelLogoutUri` と `backchannelLogoutSessionRequired` を、同じ形で足します。
2 つの機能の `feature.ts` も、`config.ts` を同じに import します。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/config.ts（抜粋）"
declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXTENSION (frontchannel-logout): the frontchannel_logout_uri client
     * metadata (Front-Channel Logout 1.0 §2). When the logout endpoint ends a
     * browser session the client logged into, the logout page opens this URI
     * in a hidden iframe, with the iss and sid query parameters added to the
     * query it has. Front-Channel Logout 1.0 §2 asks for an absolute URI
     * without a fragment whose scheme, host and port are those of one of the
     * redirectUris; POST /register checks that, a client of the settings or
     * the database is not checked. The logout page opens only an http or
     * https URI. Omitted: the client is not told of the logout. The memory
     * database keeps it with the client, the SQL and key-value databases in
     * the payload of the client. A client registered through POST /register
     * (dynamic-client-registration) has it as frontchannel_logout_uri in
     * registrationMetadata instead.
     */
    frontchannelLogoutUri?: string;
    /**
     * EXTENSION (frontchannel-logout): the
     * frontchannel_logout_session_required client metadata (Front-Channel
     * Logout 1.0 §2): true when the client needs the iss and sid query
     * parameters on its logout URI. The OP adds both to every logout URI and
     * puts sid into every ID Token of a browser session whatever this value
     * says, so nothing reads it; POST /register stores it and returns it in
     * its response. Default false.
     */
    frontchannelLogoutSessionRequired?: boolean;
  }
}
```

`backchannel-logout` の `config.ts` には、メンバーのほかに、ログアウトトークンの有効期限と、RP の応答を待つ時間の設定 `backchannelLogoutConfig` もあります。
その設定は [バックチャネルでログアウトを知らせる](../backchannel-logout/) で扱います。

SQL と KV のデータベースの `registerClient()` は、列のないメンバーをクライアントのペイロードに残すので、データベースのスキーマは変えていません。
機能を外して生成すると、その機能のディレクトリと一緒に、メンバーも消えます。

5 つのメンバーをすべて `rp-initiated-logout` の `config.ts` に置く形は、採りませんでした。
その形では、フロントチャネルやバックチャネルの機能を持たない OP にも、使われないメンバーが残ります。
基本の `config.ts` の `RegisteredClient` に直接書く形も、同じ理由で採りませんでした。

### 静的なクライアントと動的クライアント登録のクライアントの両方から読む

動的クライアント登録のクライアントは、登録したメタデータを、仕様の名前のまま `registrationMetadata` に持ちます。
DPoP の `dpopBoundAccessTokensOf()` と mTLS の `registeredCertificateSubjectOf()` は、静的なクライアントのメンバーと、この `registrationMetadata` の両方を、一つの関数で読みます。
ログアウトのメタデータも、同じ形の関数で読みます。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.ts（抜粋）"
/**
 * クライアントが登録した `post_logout_redirect_uris` を返す。
 *
 * 設定やデータベースに登録したクライアントは `RegisteredClient` の `postLogoutRedirectUris`（`config.ts` が足すメンバー）で、動的クライアント登録のクライアントは `registrationMetadata` の `post_logout_redirect_uris` で値を持つ。
 * 両方にあるときは、メンバーの値を使う。
 * 値が配列でなければ空の配列を返し、配列の中の文字列でない要素は返さない。
 *
 * @spec RP-Initiated Logout 1.0 §3.1
 */
export function postLogoutRedirectUrisOf(client: ClientInfo): readonly string[] {
  const { postLogoutRedirectUris, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = postLogoutRedirectUris ?? registrationMetadata?.['post_logout_redirect_uris'];
  return Array.isArray(value) ? value.filter((uri): uri is string => typeof uri === 'string') : [];
}
```

`frontchannel-logout` と `backchannel-logout` にも、同じ名前のファイルに、`frontchannelLogoutUri` を読む `frontchannelLogoutUriOf()` と、`backchannelLogoutUri` を読む `backchannelLogoutUriOf()` を置きました。
フロントチャネルの関数を示します。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.ts（抜粋）"
export function frontchannelLogoutUriOf(client: ClientInfo): string | undefined {
  const { frontchannelLogoutUri, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = frontchannelLogoutUri ?? registrationMetadata?.['frontchannel_logout_uri'];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
```

値が文字列でないときと、空の文字列のときは `undefined` を返し、そのクライアントは URI を登録していないものとして扱います。
計画では文字列かどうかだけを見る予定でしたが、空の文字列を URI として開いたり送ったりしないように、実装で足しました。
両方にあるときにメンバーを使うのは、mTLS の `registeredCertificateSubjectOf()` と同じです。

同じファイルには、使う前に URI を確かめる関数も置きました。
フロントチャネルの `isOpenableFrontchannelLogoutUri()` は、`https` か `http` の絶対 URI だけを iframe で開いてよいとします。
バックチャネルの `isAllowedBackchannelLogoutUri()` は、クライアントの `jwks_uri` と同じ規則で、ログアウトトークンを送ってよい URI かを確かめます。
静的なクライアントの値は登録のときに確かめないので、開く前と送る前に止めるためです。
2 つの関数の振る舞いは、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) と [バックチャネルでログアウトを知らせる](../backchannel-logout/) で扱います。

`frontchannel_logout_session_required` と `backchannel_logout_session_required` を読む関数は、置いていません。
問い 7 と問い 8 で選ばれた案 A では、OP がこの値によらず `sid` を送るからです。

動的クライアント登録で登録するときに、値をメンバー（`postLogoutRedirectUris` など）へ写す形は、採りませんでした。
その形では、動的クライアント登録の機能のコード（`store.ts` の `toClientRegistration()`）が、ログアウトの機能のメンバーの名前を知ることになります。
ログアウトの機能を外して生成しても、その名前が動的クライアント登録の機能に残ります。

### 動的クライアント登録で、機能ごとのステップが受け付ける

登録エンドポイントは、メタデータを検証するステップの後に、機能ごとのステップを owner block で並べています。
DPoP と mTLS のブロックの後ろに、ログアウトの 3 つの機能のブロックを足しました。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts（抜粋）"
    // [validate-post-logout-redirect-uris] (feature: rp-initiated-logout) post_logout_redirect_uris を検証して登録する — RP-Initiated Logout 1.0 §3.1 / RFC 7591 §2
    const { postLogoutClient, postLogoutRejection } = registerPostLogoutRedirectUris(metadata, mtlsClient ?? dpopClient ?? client);
    if (postLogoutRejection) return postLogoutRejection;

    // [validate-backchannel-logout-metadata] (feature: backchannel-logout) バックチャネルのログアウトのメタデータを検証して登録する — OIDC Back-Channel Logout 1.0 §2.2 / RFC 7591 §2
    const { backchannelLogoutClient, backchannelLogoutRejection } = registerBackchannelLogoutMetadata(metadata, postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (backchannelLogoutRejection) return backchannelLogoutRejection;

    // [validate-frontchannel-logout-metadata] (feature: frontchannel-logout) フロントチャネルのログアウトのメタデータを検証して登録する — OIDC Front-Channel Logout 1.0 §2 / RFC 7591 §2
    const { frontchannelLogoutClient, frontchannelLogoutRejection } = registerFrontchannelLogoutMetadata(metadata, backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (frontchannelLogoutRejection) return frontchannelLogoutRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
```

計画ではフロントチャネルのブロックを先に置いていましたが、実装ではバックチャネルのブロックを先にしました。
バックチャネルの機能を先に実装し、フロントチャネルのブロックをその後ろに足したからです。
バックチャネルのステップの定義（`after`）は変えずに済み、フロントチャネルのステップが `after` にバックチャネルのステップを挙げています。
CLI の機能の一覧（`packages/cli/src/registry.ts`）と `features/enabled.ts` も、`rp-initiated-logout`、`backchannel-logout`、`frontchannel-logout` の順です。
この順が OP の応答に出るのは、2 つ以上のブロックの値が規則に反するときです。
そのときは、前のブロックのエラーを返します。

`store-client` と `respond` のステップの定義には、3 つのステップが作るクライアントを、なくてもよい入力として足しました。
登録エンドポイントのステップの一覧（`endpoint.ts`）にも、3 つのステップを同じ順に足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts（差分の抜粋）"
-  consumes: ['client', 'dpopClient', 'mtlsClient'],
-  optional: ['dpopClient', 'mtlsClient'],
+  consumes: ['client', 'dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
+  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
```

CLI は、機能を外して生成すると、その機能のブロックを取り除き、後のブロックが読む値を `undefined` の定数に置き換えます。
ログアウトの機能を持たない `samples/express-flyio` の登録エンドポイントは、生成し直すと次の形になりました。

```ts title="samples/express-flyio/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts（抜粋）"
    const dpopClient = undefined;

    const mtlsClient = undefined;

    const postLogoutClient = undefined;

    const backchannelLogoutClient = undefined;

    const frontchannelLogoutClient = undefined;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
```

機能を有効にしていない OP の登録エンドポイントには、その機能の値を確かめるステップがありません。
値は、メタデータを検証するステップが、理解しないメタデータとして捨てます。
Next.js の雛形では、同じブロックを `apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` に置きました。

3 つの機能の値を一つのステップで確かめる形は、採りませんでした。
一つのステップにすると、`rp-initiated-logout` だけを有効にした OP にも、フロントチャネルとバックチャネルの値を確かめるコードが残ります。
また、`rp-initiated-logout` のステップからフロントチャネルとバックチャネルの機能の関数を呼ぶと、registry の `requires` に挙げていない機能のファイルを読むことになり、import の境界の検査（`.github/scripts/lint-import-boundaries.mjs`）に反します。
`requires` に `rp-initiated-logout` を挙げるのは、フロントチャネルとバックチャネルの機能の側だからです。

ログアウトの機能を有効にし、動的クライアント登録を有効にしていない OP でも、ステップのファイルは生成されます。
登録エンドポイントがないので、どこからも呼ばれません。
DPoP の登録のステップも、同じ扱いです。

### 各ステップは、値を確かめて、登録するクライアントのメタデータに入れる

ステップは、DPoP の `registerDpopClientMetadata()` と同じ形にしました。
`post_logout_redirect_uris` のステップを示します。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts（抜粋）"
export function registerPostLogoutRedirectUris<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): PostLogoutRedirectUrisRegistration<Client> {
  const value = 'post_logout_redirect_uris' in client.metadata
    ? client.metadata['post_logout_redirect_uris']
    : metadata['post_logout_redirect_uris'];
  if (value === undefined) return {};
  if (!isRegistrablePostLogoutRedirectUris(value)) {
    return {
      postLogoutRejection: {
        status: 400,
        body: {
          error: 'invalid_client_metadata',
          error_description:
            'post_logout_redirect_uris must be an array of absolute URIs without a fragment that use neither a dangerous scheme nor non-loopback http',
        },
        headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
      },
    };
  }
  return { postLogoutClient: { ...client, metadata: { ...client.metadata, post_logout_redirect_uris: [...value] } } };
}

/**
 * 値が、登録できる `post_logout_redirect_uris` かを返す。
 *
 * 文字列の配列で、どの要素も `URL` として読め（スキームを持つ絶対 URI である）、core の `validateRegisteredRedirectUris()` が例外を投げないときに `true` を返す。
 * 空の配列は、登録できる値として `true` を返す。
 *
 * @spec RP-Initiated Logout 1.0 §3.1
 */
function isRegistrablePostLogoutRedirectUris(value: unknown): value is string[] {
  if (!Array.isArray(value) || !value.every((uri) => typeof uri === 'string' && isAbsoluteUri(uri))) {
    return false;
  }
  try {
    validateRegisteredRedirectUris(value);
    return true;
  } catch {
    return false;
  }
}
```

前のステップ（メタデータの検証）が、動的クライアント登録の設定の `customClientMetadata` で `client.metadata` に値を入れていれば、リクエストの値の代わりにその値を確かめます。
値を省略した登録には、何も入れません。
core の `validateRegisteredRedirectUris()` は、フラグメントがないこと、スキームがあること、`javascript:` などの危険なスキームでないこと、`http` ならホストがループバックアドレスであることを確かめます。
この関数はスキームがあるかを `:` の有無で見るので、`URL` として読めることは、同じファイルの `isAbsoluteUri()` で別に確かめます。
空の配列は、戻り先のないクライアントとして登録します。
値を省略したときと同じに、そのクライアントのログアウトはリダイレクトしません。

`frontchannel-logout` のステップは、同じ機能の `logout-uri.ts` の純関数 `isRegistrableFrontChannelLogoutUri()` に、登録するクライアントの `redirectUris` と、機密クライアントかどうか（`allowHttp`）を渡して確かめます。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts（抜粋）"
  const uri = registeredValueOf(metadata, client, 'frontchannel_logout_uri');
  const sessionRequired = registeredValueOf(metadata, client, 'frontchannel_logout_session_required');
  if (
    uri !== undefined
    && (typeof uri !== 'string'
      || !isRegistrableFrontChannelLogoutUri(uri, {
        redirectUris: client.redirectUris,
        allowHttp: client.clientType === 'confidential',
      }))
  ) {
    return {
      frontchannelLogoutRejection: invalidClientMetadata(
        'frontchannel_logout_uri must be an absolute URI without a fragment on the scheme, host and port of a redirect_uri, using https, or http for a confidential client',
      ),
    };
  }
  if (sessionRequired !== undefined && typeof sessionRequired !== 'boolean') {
    return { frontchannelLogoutRejection: invalidClientMetadata('frontchannel_logout_session_required must be a boolean') };
  }
  return {
    frontchannelLogoutClient: {
      ...client,
      metadata: {
        ...client.metadata,
        ...(uri === undefined ? {} : { frontchannel_logout_uri: uri }),
        frontchannel_logout_session_required: sessionRequired ?? false,
      },
    },
  };
```

`isRegistrableFrontChannelLogoutUri()` は、URI を `URL` として読めること、フラグメントがないこと、`https`（`allowHttp` なら `http` も）であること、オリジンが `redirectUris` のどれかと同じであることを確かめます。
`registeredValueOf()` は、`client.metadata` にその名前があればその値を、なければリクエストの値を返す、同じファイルの関数です。

`backchannel-logout` のステップは、同じ形で、同じファイルの `isRegistrableBackchannelLogoutUri()` で確かめます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts（抜粋）"
  if (uri !== undefined && (typeof uri !== 'string' || !isRegistrableBackchannelLogoutUri(uri, client.clientType === 'confidential'))) {
    return {
      backchannelLogoutRejection: invalidClientMetadata(
        'backchannel_logout_uri must be an absolute URI without a fragment that uses https, or http for a confidential client',
      ),
    };
  }
```

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts（抜粋）"
function isRegistrableBackchannelLogoutUri(uri: string, allowHttp: boolean): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (uri.includes('#')) return false;
  return url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
}
```

計画では、`backchannel_logout_uri` について、絶対 URI でフラグメントがないことだけを確かめる予定でした。
実装では、スキームが `https` であることと、`http` を機密クライアントにだけ認めることも確かめます。
フロントチャネルの URI と同じ条件にそろえるためで、バックチャネルの機能をレビューしたときに足しました。

OP がログアウトトークンを送る先の規則（`https` の公開されたホストだけ）は、登録のステップでは当てず、送る前の `isAllowedBackchannelLogoutUri()` だけが当てます。
バックチャネルの機能を実装したときは、この規則を登録のときにも当てていました。
レビューで、この点は [登録するログアウトの URI を確かめる](./logout-uri-validation/) が人に尋ねていて、まだ答えがないと分かったので、登録のステップから外しました。
そのため、機密クライアントは、`http` の URI や、プライベートアドレスの URI も登録できます。
設定の `allowInsecureClientJwksUri` が `false` なら、OP はそこへログアウトトークンを送らず、送らなかったホストと理由をログに残します。

`frontchannel_logout_session_required` と `backchannel_logout_session_required` は、真偽値でなければ断り、省略されれば `false` として登録します。
登録した値は、登録の応答でも返ります。
そのため、2 つの機能を有効にした OP では、`POST /register` のどの 201 の応答にも、この 2 つの値が入ります。
DPoP の `dpop_bound_access_tokens` が、省略されれば `false` として返るのと同じです。
登録の応答を比べていた既存のテスト（DPoP のステップのテストと、登録エンドポイントのテスト）は、この 2 つの値を足して直しました。

拒むときの 400 のレスポンスは、DPoP と mTLS のステップと同じに、ステップのファイルの中で組み立てます。
本文は `invalid_client_metadata` の JSON で、`Cache-Control: no-store` と `Pragma: no-cache` を付けます。
動的クライアント登録の機能のエラーの型を使わないのは、ログアウトの機能が、動的クライアント登録の機能なしでも生成されるからです。
どの値を断るかの根拠と、まだ人に尋ねている点は、[登録するログアウトの URI を確かめる](./logout-uri-validation/) にあります。

### これまでの設定と環境変数を消す

`rpInitiatedLogoutConfig.postLogoutRedirectUris` と、その値を渡す環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` を消しました。
apps/hono では、起動のときに環境変数を読むコードを消しました。

```diff lang="ts" title="apps/hono/src/app.ts（差分の抜粋）"
   // tests/e2e and the conformance suite sign in as testuser / otheruser.
   await registerDevelopmentUsers(db);
 
-  const postLogoutRedirectUris = readPostLogoutRedirectUris(env);
-  if (postLogoutRedirectUris) {
-    rpInitiatedLogoutConfig.postLogoutRedirectUris = postLogoutRedirectUris;
-  }
   applyCrossAppAccess(env, db);
   applyWagDraft02(env);
```

戻り先は、クライアントの `postLogoutRedirectUris` に書きます。
E2E では、環境変数を消し、`e2e-client` の登録に戻り先を足しました。

```diff lang="ts" title="tests/e2e/playwright.config.ts（差分の抜粋）"
     clientId: 'e2e-client',
     clientSecret: 'e2e-client-secret',
     redirectUris: [`${clientBaseURL}/callback`],
+    // EXTENSION (RP-Initiated Logout 1.0 §3.1): the E2E client's
+    // post-logout return page. A sample OP generated without the feature
+    // ignores the member; the logout spec skips itself via discovery.
+    postLogoutRedirectUris: [`${clientBaseURL}/logged-out`],
     clientType: 'confidential',
@@
-        // EXPERIMENTAL (RP-Initiated Logout 1.0 §3): register the E2E client's
-        // post-logout return page. A sample OP generated without the feature
-        // ignores the variable; the logout spec skips itself via discovery.
-        OIDC_POST_LOGOUT_REDIRECT_URIS_JSON: JSON.stringify({
-          'e2e-client': [`${clientBaseURL}/logged-out`],
-        }),
```

ほかに、次のところから設定と環境変数を消しました。

- `apps/hono/src/settings.ts` の `readPostLogoutRedirectUris()` と、そのテスト。
- `apps/nextjs/src/settings.ts` の同じ関数と、`apps/nextjs/src/dev-data.ts` で設定に値を入れる処理、それぞれのテスト。
- `samples/hono-cloudflare/src/app.ts` の環境変数の読み込みと、`samples/hono-cloudflare/package.json` の起動の `--var`。`src/oidc-provider` は手で直さず、CLI で生成し直しました。
- `packages/live-op/src/seed.ts`：戻り先を `client-1` の登録の `postLogoutRedirectUris` へ移しました。`packages/live-op/src/workspace.ts`：ワークスペースごとに設定を入れ替える処理を消しました。設定はプロセスに一つでしたが、戻り先はクライアントと一緒にワークスペースのデータベースに入るので、入れ替える必要がなくなりました。
- `tests/conformance`：この対応の最初のコミットで、ハーネスはクライアントごとの戻り先を `post-logout-redirect-uris.json` に書き、`scripts/run-op.sh` と `docker-compose.yml` を通して環境変数で OP に渡していました。その 3 か所を消しました。静的なクライアントには、`createLogoutMetadata()` がすでにメンバーの名前で値を書いています。
- `docs/library-document/src/content/docs/guides/rp-initiated-logout.md`（書き換えた時点では `experimental/` の下）の「設定」を、クライアントのメタデータと動的クライアント登録の説明に書き換えました。`packages/cli/src/registry.ts` の説明も、クライアントの `post_logout_redirect_uris` と比べると書き換えました。
- `packages/cli/README.md` は、機能ごとの設定オブジェクトの例に `rpInitiatedLogoutConfig` を挙げていたので、`idJagConfig` に差し替えました。

```diff lang="js" title="tests/conformance/scripts/create-op-config.mjs（この対応の最初のコミットからの差分の抜粋）"
     clients: plan.clients.map((client) =>
       createStaticClient({ ...client, redirectUris, requestObjectJwks: clientJwks, logout }),
     ),
-    postLogoutRedirectUris:
-      logout === undefined
-        ? {}
-        : Object.fromEntries(plan.clients.map((client) => [client.clientId, logout.postLogoutRedirectUris])),
   };
```

この変更を決めた時点では、`rp-initiated-logout` は実験的な機能だったので、互換を保つ道は残していません。
同じ PR で、この機能を拡張機能に移しましたが、互換を保つ道は足していません。
生成コードの設定が変わることは、changeset で利用者に知らせます。

```md title=".changeset/cli-logout-profiles.md（抜粋）"
- **破壊的変更（`rp-initiated-logout`）：RP-Initiated Logout の戻り先**：`features/rp-initiated-logout/config.ts` の `rpInitiatedLogoutConfig`（`postLogoutRedirectUris`）を削除した。戻り先は、クライアントの登録の `postLogoutRedirectUris`（クライアントメタデータ `post_logout_redirect_uris`）に書く。`--enable dynamic-client-registration` も有効なら、`POST /register` でも登録でき、登録した値は応答で返る。`rpInitiatedLogoutConfig.postLogoutRedirectUris` に値を入れていた場合は、各クライアントの `postLogoutRedirectUris` に移す。移さないと、ログアウトの後に RP へリダイレクトしない。リポジトリのアプリ（`apps/hono`、`apps/nextjs`）と Cloudflare のサンプル（`samples/hono-cloudflare`）がこの設定に入れていた環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` も削除した。これらを元にした OP では、戻り先を `OIDC_CLIENTS_JSON` の各クライアントの `postLogoutRedirectUris` に移す。
```

台帳のほかで消した名前が残っているのは、CHANGELOG、地図の配線の監査の古い記録（`apps/map/docs/wiring-audit/before.json`）、変更メモ、changeset だけです。

## 検討事項

この方針の下にあるケースは 2 つです。
1 つ目が値の置き場所、2 つ目が登録のときの値の形です。

1. [ログアウトのメタデータの置き場所](./client-metadata-location/)：値の置き場所と、動的クライアント登録で受け付けるかを決めた検討で、「実装」のどの手順も、この答えを前提にしています。5 つの値を `RegisteredClient` に置くか、これまでの設定と両方から読むか、機能ごとの設定に置くかを比べました。2026-12-15 に会話で問い 3 として尋ね、`RegisteredClient` に置き、動的クライアント登録でも受け付け、これまでの設定を消す案 A が選ばれ、その形で実装しました。
2. [登録するログアウトの URI を確かめる](./logout-uri-validation/)：「各ステップは、値を確かめて、登録するクライアントのメタデータに入れる」の手順から出てきた検討です。絶対 URI であること、フラグメントがないこと、フロントチャネルのオリジンの一致は仕様が決めているので、仕様どおりと見立て、合意を待たずに実装しました。`http` を認める範囲と、拒むときに 400 の `invalid_client_metadata` を返すことは、仕様が OP に任せているところを、いまの登録エンドポイントに合わせて決めています。`backchannel_logout_uri` の登録に送る先の規則を当てるかと、静的なクライアントの値を使うときにどこまで確かめるかは、人に尋ねたままです。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) の案 A に合わせて、`isRegistrableFrontChannelLogoutUri()` を `packages/experimental` から `frontchannel-logout` の `logout-uri.ts` へ移し、機能のコメントから実験的な機能だという断り書きを消したので、引いたコードと説明を合わせた。振る舞いは変えていない。
