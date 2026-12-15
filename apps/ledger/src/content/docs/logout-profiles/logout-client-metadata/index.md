---
title: "ログアウトのメタデータをクライアントに持たせる"
description: post_logout_redirect_uris とフロントチャネル・バックチャネルのログアウトの URI を、値を使う機能が RegisteredClient のメンバーとして足し、動的クライアント登録でも機能ごとのステップで確かめて受け付け、いまの設定と環境変数を消す計画。
status: proposed
focus: [register]
---

## このページを読む目的

ログアウトに使う 5 つのクライアントメタデータを、OP がどこに持ち、どう読み、動的クライアント登録でどう受け付けるかを、計画しているコードで確かめるためのページです。
5 つは、`post_logout_redirect_uris`、`frontchannel_logout_uri`、`frontchannel_logout_session_required`、`backchannel_logout_uri`、`backchannel_logout_session_required` です。
まだ実装していません。
ここに書いたコードは、置き場所の問い（問い 3）で推す案の形です。
読んだ後は、置き場所を選ぶケースと、登録のときに断る値を決めるケースへ進んでください。

## 判断してほしいこと

- 5 つの値を、値を使う機能の `config.ts` が `RegisteredClient` に足す形でよいか。すべてを `rp-initiated-logout` に置く形は採りませんでした。
- 値を読む関数を、DPoP の `dpopBoundAccessTokensOf()` と同じに、静的なクライアントのメンバーと、動的クライアント登録のクライアントの `registrationMetadata` の両方から読む形でよいか。
- 動的クライアント登録の検査を、機能ごとの 3 つのステップに分け、登録エンドポイントに並べる形でよいか。
- 静的なクライアントの値を、登録のときに確かめない形でよいか。設計では、まだ決めていません。

置き場所をどれにするかは [ログアウトのメタデータの置き場所](./client-metadata-location/) で、登録のときにどの値を断るかは [登録するログアウトの URI を確かめる](./logout-uri-validation/) で判断を求めます。
置き場所は、2026-12-15 に会話で問い 3 として尋ね、答えを待っています。

## いま見ているところ

図の「クライアントを登録する」の箱を扱います。
OP は、クライアントを 2 つの道で知ります。
1 つは、設定やデータベースに登録する静的なクライアントです。
apps/hono では、環境変数 `OIDC_CLIENTS_JSON` の値を、起動のときに `registerClient()` でデータベースに入れます。
もう 1 つは、`POST /register`（動的クライアント登録）で RP が登録するクライアントです。
この方針は、どちらの道でも、クライアントがログアウトのメタデータを持てるようにします。

手前の [CLI で選べるログアウトの機能を分ける](../cli-features/) は、`rp-initiated-logout` に加えて、`frontchannel-logout`、`backchannel-logout`、`session-management` の 3 つの機能を足すかを決めます。
このページは、その機能の単位を受けて、それぞれの値を、値を使う機能に置きます。
その分け方も問い 1 として答えを待っているので、別の分け方になれば、値を置く機能も変わります。

次の [登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) は、このページの関数でクライアントの `post_logout_redirect_uris` を読み、送られた値が一致しないときの振る舞いを決めます。
ログアウトのエンドポイントが、いまの設定の代わりにこの関数を読む変更も、そのページで示します。
[バックチャネルでログアウトを知らせる](../backchannel-logout/) と [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は、セッションに記録したクライアントのログアウトの URI を、このページの関数で読みます。

## 実装

ここに書くのは、実装の前の計画です。
コードは、問い 3 で推す案（[置き場所のケース](./client-metadata-location/)の案 A）の形で、ほかの案になれば変わります。
どう変わるかは、各手順の最後に書きました。
apps/hono に書くコードは、Next.js の雛形（`apps/nextjs/src/app/_oidc-provider`）にも同じものを置きます。

### 値を使う機能が、RegisteredClient にメンバーを足す

`RegisteredClient` の説明は、機能が自分のクライアントメタデータを、その機能のディレクトリから `declare module` で足すと決めています。
その決まりに沿って、`rp-initiated-logout` の `config.ts` が `postLogoutRedirectUris` を足します。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/config.ts（計画）"
declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXPERIMENTAL (rp-initiated-logout): the post_logout_redirect_uris client
     * metadata (RP-Initiated Logout 1.0 §3.1). The post_logout_redirect_uri of
     * a logout request is used only when it equals one of these exactly.
     * Omitted: no logout of the client is redirected. The memory database
     * keeps it with the client, the SQL and key-value databases in the payload
     * of the client. A client registered through POST /register
     * (dynamic-client-registration) has it as post_logout_redirect_uris in
     * registrationMetadata instead.
     */
    postLogoutRedirectUris?: string[];
  }
}
```

`frontchannel-logout` の `config.ts` は `frontchannelLogoutUri?: string` と `frontchannelLogoutSessionRequired?: boolean` を、`backchannel-logout` の `config.ts` は `backchannelLogoutUri?: string` と `backchannelLogoutSessionRequired?: boolean` を、同じ形で足します。
SQL と KV のデータベースの `registerClient()` は、列のないメンバーをクライアントのペイロードに残すので、データベースのスキーマは変えません。
機能を外して生成すると、その機能のディレクトリと一緒に、メンバーも消えます。

5 つのメンバーをすべて `rp-initiated-logout` の `config.ts` に置く形は、採りませんでした。
その形では、フロントチャネルやバックチャネルの機能を持たない OP にも、使われないメンバーが残ります。
基本の `config.ts` の `RegisteredClient` に直接書く形も、同じ理由で採りませんでした。

案 C なら、このメンバーは足さず、機能ごとの設定に、クライアント ID をキーにした値を持たせます。

### 静的なクライアントと動的クライアント登録のクライアントの両方から読む

動的クライアント登録のクライアントは、登録したメタデータを、仕様の名前のまま `registrationMetadata` に持ちます。
DPoP の `dpopBoundAccessTokensOf()` と mTLS の `registeredCertificateSubjectOf()` は、静的なクライアントのメンバーと、この `registrationMetadata` の両方を、一つの関数で読みます。
ログアウトのメタデータも、同じ形の関数で読みます。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/client-metadata.ts（計画）"
/**
 * クライアントが登録した `post_logout_redirect_uris` を返す。
 *
 * 設定やデータベースに登録したクライアントは `RegisteredClient` の `postLogoutRedirectUris`（`config.ts` が足すメンバー）で、動的クライアント登録のクライアントは `registrationMetadata` の `post_logout_redirect_uris` で持つ。
 * 両方にあるときは、メンバーの値を使う。
 * 配列でなければ空の配列を返し、文字列でない要素は返さない。
 *
 * @spec RP-Initiated Logout 1.0 §3.1
 */
export function postLogoutRedirectUrisOf(client: ClientInfo): readonly string[] {
  const { postLogoutRedirectUris, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = postLogoutRedirectUris ?? registrationMetadata?.post_logout_redirect_uris;
  return Array.isArray(value) ? value.filter((uri): uri is string => typeof uri === 'string') : [];
}
```

`frontchannel-logout` と `backchannel-logout` にも、同じ名前のファイルに、`frontchannelLogoutUri` と `backchannelLogoutUri` を読む関数を置きます。
値が文字列でなければ `undefined` を返し、そのクライアントは URI を登録していないものとして扱います。
両方にあるときにメンバーを使うのは、mTLS の `registeredCertificateSubjectOf()` と同じです。

`frontchannel_logout_session_required` と `backchannel_logout_session_required` を読む関数は、置きません。
問い 7 と問い 8 の推す案では、OP がこの値によらず `sid` を送るからです。
問い 8 で別の案になれば、`frontchannel_logout_session_required` を読む関数を足します。

動的クライアント登録で登録するときに、値をメンバー（`postLogoutRedirectUris` など）へ写す形は、採りませんでした。
その形では、動的クライアント登録の機能のコード（`store.ts` の `toClientRegistration()`）が、ログアウトの機能のメンバーの名前を知ることになります。
ログアウトの機能を外して生成しても、その名前が動的クライアント登録の機能に残ります。

案 B なら、`postLogoutRedirectUrisOf()` は、いまの設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` も読み、2 つの値をどう合わせるかを決めることになります。

### 動的クライアント登録で、機能ごとのステップが受け付ける

登録エンドポイントは、メタデータを検証するステップの後に、機能ごとのステップを owner block で並べています。
いまは、DPoP と mTLS のブロックがあります。
その後ろに、ログアウトの 3 つの機能のブロックを足します。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts（計画している抜粋）"
    // [validate-mtls-client-metadata] (feature: mtls) mTLS のクライアントメタデータを検証して登録する — RFC 8705 §2.1.2 / §3.4 / RFC 7591 §2
    const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, dpopClient ?? client);
    if (mtlsRejection) return mtlsRejection;

    // [validate-post-logout-redirect-uris] (feature: rp-initiated-logout) post_logout_redirect_uris を検証して登録する — RP-Initiated Logout 1.0 §3.1 / RFC 7591 §2
    const { postLogoutClient, postLogoutRejection } = registerPostLogoutRedirectUris(metadata, mtlsClient ?? dpopClient ?? client);
    if (postLogoutRejection) return postLogoutRejection;

    // [validate-frontchannel-logout-metadata] (feature: frontchannel-logout) フロントチャネルのログアウトのメタデータを検証して登録する — Front-Channel Logout 1.0 §2 / RFC 7591 §2
    const { frontchannelClient, frontchannelRejection } = registerFrontchannelLogoutMetadata(
      metadata,
      postLogoutClient ?? mtlsClient ?? dpopClient ?? client,
    );
    if (frontchannelRejection) return frontchannelRejection;

    // [validate-backchannel-logout-metadata] (feature: backchannel-logout) バックチャネルのログアウトのメタデータを検証して登録する — Back-Channel Logout 1.0 §2.2 / RFC 7591 §2
    const { backchannelClient, backchannelRejection } = registerBackchannelLogoutMetadata(
      metadata,
      frontchannelClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client,
    );
    if (backchannelRejection) return backchannelRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, backchannelClient ?? frontchannelClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
```

CLI は、機能を外して生成すると、その機能のブロックを取り除き、後のブロックが読む値を `undefined` の定数に置き換えます。
いまも、DPoP と mTLS を持たない `samples/express-flyio` の登録エンドポイントには、`const dpopClient = undefined;` と `const mtlsClient = undefined;` が残っています。
そのため、機能を有効にしていない OP の登録エンドポイントには、その機能の値を確かめるステップがなく、値は理解しないメタデータとして捨てられます。
`store-client` と `respond` のステップの定義（`consumes` と `optional`）と、登録エンドポイントのステップの一覧（`endpoint.ts`）にも、3 つのステップの値を足します。
Next.js の雛形では、同じブロックを `apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` に置きます。

3 つの機能の値を一つのステップで確かめる形は、採りませんでした。
一つのステップにすると、`rp-initiated-logout` だけを有効にした OP にも、フロントチャネルとバックチャネルの値を確かめるコードが残ります。
また、そのステップからフロントチャネルとバックチャネルの機能の関数を呼ぶと、機能のファイルがほかの機能のファイルを読むことになり、import の境界の検査に反します。

ログアウトの機能を有効にし、動的クライアント登録を有効にしていない OP でも、ステップのファイルは生成されます。
登録エンドポイントがないので、どこからも呼ばれません。
DPoP の登録のステップも、同じ扱いです。

案 C なら、このステップは足さず、動的クライアント登録ではログアウトのメタデータを受け付けません。

### 各ステップは、値を確かめて、登録するクライアントのメタデータに入れる

ステップは、DPoP の `registerDpopClientMetadata()` と同じ形にします。
`post_logout_redirect_uris` のステップを示します。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts（計画している抜粋）"
/**
 * 登録するクライアントのメタデータに `post_logout_redirect_uris` を入れて返す。
 *
 * 値は文字列の配列で、どの要素も `redirect_uris` と同じ規則（core の `validateRegisteredRedirectUris()`）に通らなければならない。
 * 通る値は、`client.metadata` に `post_logout_redirect_uris` の名前で入れたクライアントを `postLogoutClient` に入れて返す。
 * 保存したクライアントは `registrationMetadata` にこの値を持つので、`postLogoutRedirectUrisOf()` が読む。
 * 省略したときは、何も入れずに返す。
 *
 * 前のステップ（メタデータの検証）が、動的クライアント登録の設定の `customClientMetadata` でこの値を登録していれば、リクエストの値の代わりにその値を確かめる。
 * 規則に反する値は登録せず、400 の `invalid_client_metadata` のレスポンスの記述を `postLogoutRejection` に入れて返す。
 *
 * @spec RP-Initiated Logout 1.0 §3.1
 * @spec RFC 7591 §2
 * @spec RFC 7591 §3.2.2
 */
export function registerPostLogoutRedirectUris<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): PostLogoutRedirectUrisRegistration<Client> {
  const value = 'post_logout_redirect_uris' in client.metadata
    ? client.metadata['post_logout_redirect_uris']
    : metadata['post_logout_redirect_uris'];
  if (value === undefined) return {};
  if (!isRegistrablePostLogoutRedirectUris(value)) {
    return { postLogoutRejection: invalidClientMetadata('post_logout_redirect_uris must be an array of absolute URIs without a fragment') };
  }
  return { postLogoutClient: { ...client, metadata: { ...client.metadata, post_logout_redirect_uris: [...value] } } };
}
```

`isRegistrablePostLogoutRedirectUris()` は、値が文字列の配列で、core の `validateRegisteredRedirectUris()` が例外を投げないときに `true` を返す、同じファイルの関数です。
`frontchannel-logout` のステップは、先に置いた純関数 `isRegistrableFrontChannelLogoutUri()` に、登録するクライアントの `redirectUris` と、機密クライアントかどうか（`allowHttp`）を渡して確かめます。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts（計画している抜粋）"
  const uri = metadata['frontchannel_logout_uri'];
  if (
    uri !== undefined &&
    (typeof uri !== 'string' ||
      !isRegistrableFrontChannelLogoutUri(uri, {
        redirectUris: client.redirectUris,
        allowHttp: client.clientType === 'confidential',
      }))
  ) {
    return { frontchannelRejection: invalidClientMetadata('frontchannel_logout_uri must be an absolute URI on the origin of a redirect_uri') };
  }
```

`isRegistrableFrontChannelLogoutUri()` は `packages/experimental/src/frontchannel-logout/logout-uri.ts` にあり、URI を `URL` として読めること、フラグメントがないこと、`https`（`allowHttp` なら `http` も）であること、オリジンが `redirectUris` のどれかと同じであることを確かめます。
`backchannel-logout` のステップは、絶対 URI でフラグメントがないことを確かめます。
送る先を `https` に限るかと、localhost やプライベートアドレスを拒むかは、[バックチャネルでログアウトを知らせる](../backchannel-logout/) の問い 7 のケースで決まります。
その答えをこの登録のステップにも当てるかは、まだ決めていません。
`frontchannel_logout_session_required` と `backchannel_logout_session_required` は、真偽値でなければ断り、省略すれば `false` として登録します。
どの値を断るかの根拠は、[登録するログアウトの URI を確かめる](./logout-uri-validation/) にあります。

拒むときの 400 のレスポンスは、DPoP と mTLS のステップと同じに、ステップのファイルの中で組み立てます（`invalidClientMetadata()`）。
動的クライアント登録の機能のエラーの型を使わないのは、ログアウトの機能が、動的クライアント登録の機能なしでも生成されるからです。

### いまの設定と環境変数を消す

`rpInitiatedLogoutConfig.postLogoutRedirectUris` と、その値を渡す環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` を消します。
apps/hono では、起動のときに環境変数を読む次のコードを消します。

```diff lang="ts" title="apps/hono/src/app.ts（計画している差分）"
   // tests/e2e and the conformance suite sign in as testuser / otheruser.
   await registerDevelopmentUsers(db);
 
-  const postLogoutRedirectUris = readPostLogoutRedirectUris(env);
-  if (postLogoutRedirectUris) {
-    rpInitiatedLogoutConfig.postLogoutRedirectUris = postLogoutRedirectUris;
-  }
   applyCrossAppAccess(env, db);
```

戻り先は、クライアントの `postLogoutRedirectUris` に書きます。
E2E では、環境変数を消し、`e2e-client` の登録に戻り先を足します。

```diff lang="ts" title="tests/e2e/playwright.config.ts（計画している差分）"
@@
   {
     clientId: 'e2e-client',
     clientSecret: 'e2e-client-secret',
     redirectUris: [`${clientBaseURL}/callback`],
+    postLogoutRedirectUris: [`${clientBaseURL}/logged-out`],
     clientType: 'confidential',
@@
-        OIDC_POST_LOGOUT_REDIRECT_URIS_JSON: JSON.stringify({
-          'e2e-client': [`${clientBaseURL}/logged-out`],
-        }),
```

ほかに、次のところから設定と環境変数を消します。

- `apps/hono/src/settings.ts` の `readPostLogoutRedirectUris()` と、そのテスト
- `apps/nextjs/src/settings.ts` と `apps/nextjs/src/dev-data.ts`、それぞれのテスト
- `samples/hono-cloudflare/src/app.ts` と、`samples/hono-cloudflare/package.json` の起動の `--var`（`src/oidc-provider` は手で直さず、CLI で生成し直す）
- `packages/live-op/src/seed.ts`（戻り先を `client-1` の登録へ移す）と `packages/live-op/src/workspace.ts`（ワークスペースごとに設定を入れ替える処理）
- `tests/conformance` の `post-logout-redirect-uris.json` を書く処理（`scripts/create-op-config.mjs`）、`scripts/run-op.sh` の export、`docker-compose.yml` の受け渡し。静的なクライアントには、すでにメンバーの名前で値を書いています。
- `docs/library-document/src/content/docs/experimental/rp-initiated-logout.md` の「設定」、`packages/cli/src/registry.ts` と `packages/cli/README.md` の説明

`rp-initiated-logout` は実験的な機能なので、互換を保つ道は残しません。
生成コードの設定が変わることは、changeset で利用者に知らせます。

案 B なら、この手順はせず、いまの設定と環境変数を残します。

## 検討事項

この方針の下にあるケースは 2 つです。
1 つ目が値の置き場所、2 つ目が登録のときの値の形です。

1. [ログアウトのメタデータの置き場所](./client-metadata-location/)：「値を使う機能が、RegisteredClient にメンバーを足す」「両方から読む」「いまの設定と環境変数を消す」の 3 つの手順の前提になる検討です。5 つの値を `RegisteredClient` に置くか、いまの設定と両方から読むか、機能ごとの設定に置くかを比べ、`RegisteredClient` に置いていまの設定を消す案を推しています。2026-12-15 に会話で問い 3 として尋ね、答えを待っています。答えが出るまで、この方針は実装しません。
2. [登録するログアウトの URI を確かめる](./logout-uri-validation/)：「各ステップは、値を確かめて、登録するクライアントのメタデータに入れる」の手順から出てきた検討です。絶対 URI であること、フラグメントがないこと、フロントチャネルのオリジンの一致は仕様が決めているので、仕様どおりと見立てました。`http` を認める範囲と、拒むときに 400 の `invalid_client_metadata` を返すことは、仕様が OP に任せているところを、いまの登録エンドポイントに合わせて決めています。合意を待たずに実装するケースですが、動的クライアント登録で受け付けるかどうかが問い 3 で決まるので、実装はその答えの後にします。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
