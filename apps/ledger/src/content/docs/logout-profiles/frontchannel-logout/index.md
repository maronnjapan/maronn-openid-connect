---
title: "フロントチャネルでログアウトを知らせる"
description: 実験的な機能 frontchannel-logout が、セッションを終えたときにログインしたクライアントの frontchannel_logout_uri へ iss と sid を付けた URI を session.ended で返し、ログアウトのエンドポイントがその URI を iframe に並べた画面を返してから戻すようにし、ディスカバリに対応を載せる計画。
status: proposed
focus: [frontchannel, discovery]
---

## このページを読む目的

フロントチャネルのログアウト（Front-Channel Logout 1.0）を、どのファイルにどう足すかを、コードで確かめるためのページです。
`frontchannel-logout` の機能は、ログアウトのエンドポイントがセッションを終えたときに、そのセッションにログインしたクライアントのログアウトの URI を返します。
ログアウトのエンドポイントは、その URI を iframe に並べた画面を返し、iframe を読み終えてから `post_logout_redirect_uri` へ戻します。
読んだ後は、「検討事項」の 3 つのケースを順に読んでください。
最初のケース [ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/) は、どの RP の URI を、どの画面で、いつ開くかを決めます。

## 判断してほしいこと

- iframe を並べる画面を、フロントチャネルの機能ではなく、ログアウトのエンドポイントを持つ `rp-initiated-logout` の機能の画面（Hono の `page.tsx` と `views.tsx`、Next.js の `screens.ts`）に置く形でよいか。
- その画面を、いまの完了画面の引数を増やすのではなく、アプリが差し替えられる新しいビュー `logoutNotificationPage` にする形でよいか。
- 戻す先へ、ウィンドウの `load` の後か 5 秒後の早いほうで、スクリプトの `location.replace()` で移る形でよいか。
- iframe で開く URI を、ログインしたときに覚えるのではなく、ログアウトのときにクライアントの登録（`clientResolver.findClient()`）から読む形でよいか。

OP がどの RP の URI をいつ開くかは [ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/) で、ディスカバリに載せる値は [フロントチャネルの discovery の値](./frontchannel-discovery/) で、仕様どおりと見立てた読み方を確かめてください。
URI に `iss` と `sid` を付けるかは、ケース [iframe の URI に付ける iss と sid](./iss-and-sid-parameters/) で選んでください。
2026-12-15 に会話で問い 8 として尋ね、答えはまだです。
このページの「実装」は、そのケースで推す案 A の形で書いています。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「RP の frontchannel_logout_uri を iframe で開く」です。
手前の「セッションを終える」で、ログアウトのエンドポイントはセッションを削除し、そのセッションに記録したクライアントの ID を、機能の `session.ended` に渡します。
この箱は、渡されたクライアントのうち `frontchannel_logout_uri` を登録したクライアントの URI を、ブラウザに iframe で開かせます。
この箱は、この対応で足します。
後には「post_logout_redirect_uri へ戻すか、ログアウトした画面を出す」が続きます。
その箱の振る舞いは変えませんが、iframe を開くときは、iframe と同じ画面から戻し、同じ画面に完了の文言を出します。

2 つ目は「ディスカバリ」です。
機能を有効にした OP は、フロントチャネルのログアウトに対応することと、`iss` と `sid` を渡せることを、ディスカバリの文書で知らせます。

前後のページとは、次のようにつながります。

- 機能の単位と、`Feature` の `session` のフックは、機能の分け方のページが決めます。このページは、そのフックの `identifiesSessions` と `ended` を、フロントチャネルの機能に書きます：[CLI で選べるログアウトの機能を分ける](../cli-features/)
- `frontchannel_logout_uri` を持つ `RegisteredClient` のメンバー、それを読む関数、動的クライアント登録で値を確かめるステップは、`frontchannel-logout` の機能のディレクトリに置きます。その置き場所と確かめ方は、メタデータのページが決めます：[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)
- URI の `sid` は、ID Token の `sid` を作る関数 `sessionIdClaimOf()` で作ります。その関数は、`sid` のページが決めます：[ID Token に sid を入れる](../session-id/)
- `session.ended` に渡るクライアントの一覧と、ログアウトの結果 `LogoutOutcome` に足す `frontchannelLogoutUris` は、クライアントの記録のページが決めます。このページは、その URI を画面にする部分を決めます：[セッションにログインしたクライアントを記録する](../logged-in-clients/)
- 前のページは、同じクライアントの一覧へ logout token を POST します：[バックチャネルでログアウトを知らせる](../backchannel-logout/)
- 次のページは、通知を送る代わりに、RP が尋ねる check_session_iframe を出します。その機能の `session.ended` が返す、ブラウザ状態の Cookie を消す Cookie も、このページの画面の応答に付きます：[check_session_iframe と session_state を出す](../session-management/)
- 最後のページは、Front-Channel Logout OP の認定計画を走らせます：[ログアウトの認定計画を手元と CI で走らせる](../conformance/)

## 実装

まだ実装していません。
以下は、実装の前の計画です。
`iss` と `sid` をいつも付ける形は、ケース [iframe の URI に付ける iss と sid](./iss-and-sid-parameters/) で推す案 A のものです。
ほかの案が選ばれたら、「セッションを終えたときに、iframe で開く URI を返す」の関数と、ディスカバリの `frontchannel_logout_session_supported` が変わります。
機能を分けるか（問い 1）と、ログインしたクライアントの記録の置き場所（問い 5）も答えを待っています。
この機能は、その 2 つの答えで決まる機能の単位とクライアントの記録を使うので、実装はその答えの後にします。

Next.js の雛形（`apps/nextjs/src/app/_oidc-provider/`）の同じファイルにも、同じ変更を加えます。

### URI を組み立てる純関数は packages/experimental に置いた

iframe で開く URI を組み立てる関数は、先に `packages/experimental` に置き、テストも書きました。
機能のコードは、`@maronn-openid-connect/experimental/frontchannel-logout` から読みます。

```ts title="packages/experimental/src/frontchannel-logout/logout-uri.ts（buildFrontChannelLogoutUri）"
/**
 * OP が iframe の `src` に描く、RP のログアウトの URI を返す。
 *
 * `issuer` と `sessionId` を渡したときは、登録された URI のクエリを残したまま、`iss` と `sid` のクエリパラメーターを足す。
 * Front-Channel Logout 1.0 §2 は、OP がこの二つを付けてよく（MAY）、どちらかを付けるなら両方を付けなければならない（MUST）としている。
 * 片方だけを渡したときは `TypeError` を投げる。
 * どちらも渡さなければ、登録された URI をそのまま返す。
 *
 * @param options.logoutUri クライアントが登録した `frontchannel_logout_uri`
 * @param options.issuer OP の Issuer Identifier。`iss` になる
 * @param options.sessionId 終えたセッションの `sid`
 * @spec OIDC Front-Channel Logout 1.0 §2
 */
export function buildFrontChannelLogoutUri(options: {
  logoutUri: string;
  issuer?: string;
  sessionId?: string;
}): string {
  const { logoutUri, issuer, sessionId } = options;
  if (issuer === undefined && sessionId === undefined) {
    return logoutUri;
  }
  if (issuer === undefined || sessionId === undefined) {
    throw new TypeError('A front-channel logout URI carries both iss and sid, or neither');
  }
  const url = new URL(logoutUri);
  url.searchParams.append('iss', issuer);
  url.searchParams.append('sid', sessionId);
  return url.toString();
}
```

関数のコメントが名指す条文は、次のとおりです。

> The OP MAY add these query parameters when rendering the logout URI,
> and if either is included, both MUST be:
>
> — OIDC Front-Channel Logout 1.0 §2

`issuer` と `sessionId` の両方を渡すと、登録された URI を `URL` として読み、クエリを残したまま `iss` と `sid` を後ろに足します。
片方だけを渡すと `TypeError` を投げるので、片方だけを付けた URI は作れません。
どちらも渡さなければ、登録された URI をそのまま返します。
案 B では、`frontchannel_logout_session_required` を登録しなかったクライアントに、この形を使います。

純関数にしたのは、`rp-initiated-logout` の機能が `packages/experimental` の関数で要求を読むのと同じく、フレームワークに依らないところを一か所でテストするためです。
同じファイルの `isRegistrableFrontChannelLogoutUri()` は、動的クライアント登録のステップが使います（[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)）。

### 機能の定義に、ディスカバリの項目と session のフックを書く

`frontchannel-logout` の機能の `feature.ts` は、ルートを持たず、ディスカバリの項目と `session` のフックだけを持ちます。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/feature.ts（計画）"
import { defineFeature } from '../feature.js';
import { frontchannelLogoutUrisOf } from './logout-uris.js';

/**
 * EXPERIMENTAL — OpenID Connect Front-Channel Logout 1.0. When the end
 * session endpoint of rp-initiated-logout ends a browser session, the logout
 * page opens the frontchannel_logout_uri of each client that logged in with
 * that session in a hidden iframe, with iss and sid (logout-uris.ts), and
 * returns to the post_logout_redirect_uri once the iframes have loaded. A
 * client registers the URI as frontchannelLogoutUri (config.ts), or as
 * frontchannel_logout_uri through POST /register.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
export const frontchannelLogout = defineFeature({
  id: 'frontchannel-logout',
  // Front-Channel Logout 1.0 §3 metadata; the sid of the logout URIs is in the ID Tokens too.
  discovery: () => ({
    frontchannel_logout_supported: true,
    frontchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    identifiesSessions: true,
    ended: frontchannelLogoutUrisOf,
  },
});
```

`identifiesSessions` を `true` にすると、[ID Token に sid を入れる](../session-id/) の 3 か所が ID Token に `sid` を入れ、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の 4 か所がクライアントを記録します。
`frontchannel_logout_session_supported` を `true` にできるのは、この `sid` が ID Token に入るからです。
ディスカバリの 3 つの値をどう決めたかは、ケース [フロントチャネルの discovery の値](./frontchannel-discovery/) にあります。
機能がルートを持たないのは、iframe を並べる画面が、ログアウトのエンドポイントの画面だからです（下の「ログアウトの画面に iframe を並べる」）。

### セッションを終えたときに、iframe で開く URI を返す

`session.ended` のフックとして呼ばれる関数を、機能のディレクトリに置きます。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.ts（計画）"
import { buildFrontChannelLogoutUri } from '@maronn-openid-connect/experimental/frontchannel-logout';
import type { ProviderDependencies } from '../../dependencies.js';
import { sessionIdClaimOf } from '../../session.js';
import { frontchannelLogoutUriOf } from './client-metadata.js';

/**
 * 終えたセッションにログインしたクライアントのうち、`frontchannel_logout_uri` を登録したクライアントの、iframe で開く URI を返す。
 *
 * ログアウトのエンドポイントがセッションを終えた後に、機能の `session.ended` として呼ばれる。
 * URI には、登録されたクエリを残したまま、OP の Issuer Identifier を `iss` に、セッションの `sid`（`sessionIdClaimOf()`）を `sid` に足す。
 * `sid` は、同じセッションで発行した ID Token の `sid` と同じ値である。
 * 登録されていないクライアントと、`frontchannel_logout_uri` を登録していないクライアントは飛ばす。
 *
 * @spec OIDC Front-Channel Logout 1.0 §2
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function frontchannelLogoutUrisOf(
  deps: Pick<ProviderDependencies, 'config' | 'clientResolver'>,
  input: { sessionId: string; clientIds: readonly string[] },
): Promise<{ frontchannelLogoutUris: string[] }> {
  const sid = await sessionIdClaimOf(input.sessionId);
  const frontchannelLogoutUris: string[] = [];
  for (const clientId of input.clientIds) {
    const client = await deps.clientResolver.findClient(clientId);
    const logoutUri = client === null ? undefined : frontchannelLogoutUriOf(client);
    if (logoutUri === undefined) continue;
    frontchannelLogoutUris.push(buildFrontChannelLogoutUri({ logoutUri, issuer: deps.config.issuer, sessionId: sid }));
  }
  return { frontchannelLogoutUris };
}
```

`frontchannelLogoutUriOf()` は、静的なクライアントの `frontchannelLogoutUri` と、動的クライアント登録のクライアントの `registrationMetadata.frontchannel_logout_uri` の両方を読み、文字列でなければ `undefined` を返す関数です。
[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が、`client-metadata.ts` に置くと決めています。

`session.ended` のフックの型は、依存に `ProviderDependencies` のすべてを、入力に `sessionId`、`subject`、`clientIds` を渡します。
この関数は、依存のうち `config` と `clientResolver` だけを、入力のうち `sessionId` と `clientIds` だけを読むので、その分だけを受け取ります。
受け取る型が狭い関数は、広い値を渡すフックの型に、そのまま入ります。

URI を、ログアウトのときにクライアントの登録から読むのは、ログインの後に RP が URI を登録し直しても、新しい URI を開くためです。
ログインのときに URI をセッションの記録に入れる形は、記録の形（問い 5）を、フロントチャネルのためだけに広げることになるので、採りませんでした。
`ClientResolver` は、クライアントを一つずつ引く `findClient()` しか持たないので、クライアントごとに呼びます。
セッションの記録は同じクライアントを一つとして持つので、一つのクライアントの URI は一度だけ返ります。

案 B が選ばれたら、ループの中で `frontchannel_logout_session_required` を読み、`true` のクライアントにだけ `issuer` と `sessionId` を渡します。
案 C なら、どちらも渡さず、`sid` も計算しません。

### ログアウトの画面に iframe を並べる

ログアウトのエンドポイントの 2 つのステップは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の計画で、`redirect` と `completed` の結果に `frontchannelLogoutUris` を入れます。
その結果を HTTP にするのは、`rp-initiated-logout` の機能の `page.tsx` の `respond()` です。
URI が一つ以上あるときだけ、iframe を並べた画面を返すように直します。

```diff lang="tsx" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx（respond の計画）"
   if (outcome.kind === 'redirect') {
+    if (outcome.frontchannelLogoutUris.length > 0) {
+      // RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3）。
+      return withCookies(
+        renderLogoutNotificationPage(c, { frontchannelLogoutUris: outcome.frontchannelLogoutUris, redirectTo: outcome.location }),
+        outcome.cookies,
+      );
+    }
     // 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。
     // `state` はすでに付いている。
     return redirectWithCookies(outcome.location, outcome.cookies);
   }
+  if (outcome.frontchannelLogoutUris.length > 0) {
+    return withCookies(
+      renderLogoutNotificationPage(c, { frontchannelLogoutUris: outcome.frontchannelLogoutUris }),
+      outcome.cookies,
+    );
+  }
   return withCookies(renderLogoutCompletedPage(c, {}), outcome.cookies);
```

`renderLogoutNotificationPage()` は、いまの `renderLogoutCompletedPage()` と同じく、`logoutViews()` でビューを選んで `renderView()` に渡す関数で、`page.tsx` に足します。
URI がないときは、いまと同じに 302 と完了画面を返すので、フロントチャネルの機能を有効にしない OP の応答は変わりません。

ビューは、`views.tsx` に足します。

```tsx title="apps/hono/src/oidc-provider/features/rp-initiated-logout/views.tsx（足すビューの計画）"
export interface LogoutNotificationPageParams {
  /** iframe で開く RP のログアウトの URI。`iss` と `sid` はもう付いている。 */
  frontchannelLogoutUris: readonly string[];
  /** iframe を読み終えた後に移る `post_logout_redirect_uri`（`state` 付き）。戻さないときは無い。 */
  redirectTo?: string;
}

/** 戻す先のリンクへ、ウィンドウの load（iframe を読み終えた後）か 5 秒後の早いほうで、一度だけ移るスクリプト。 */
const CONTINUE_AFTER_LOAD =
  "<script>(function(){var done=false;function go(){if(done)return;done=true;location.replace(document.getElementById('continue').href);}window.addEventListener('load',go);setTimeout(go,5000);})();</script>";

/**
 * RP のログアウトの URI を、見えない iframe で開く画面を描画する。
 *
 * URI ごとに `iframe` を一つ置く。
 * `redirectTo` があれば、そこへのリンクを置き、スクリプトでそこへ移る。meta refresh と `Refresh` ヘッダーは使わない。
 * `redirectTo` が無ければ、完了画面と同じ文言を出す。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec RP-Initiated Logout 1.0 §3
 */
function defaultLogoutNotificationPage(params: LogoutNotificationPageParams): JSX.Element {
  const iframes = params.frontchannelLogoutUris.map((uri) => <iframe hidden src={uri}></iframe>);
  if (params.redirectTo === undefined) {
    return (
      <Layout title="Logged out">
        <h1>Logged out</h1>
        <p>You have been logged out.</p>
        <p>You can close this page.</p>
        {iframes}
      </Layout>
    );
  }
  return (
    <Layout title="Logging out">
      <h1>Logging out</h1>
      {iframes}
      <p><a id="continue" href={params.redirectTo}>Continue</a></p>
      {raw(CONTINUE_AFTER_LOAD)}
    </Layout>
  );
}
```

`Views` には、ほかのログアウトの画面と同じく、任意のメンバー `logoutNotificationPage?(params: LogoutNotificationPageParams): ViewResult` を足し、`logoutViews()` は、アプリが差し替えていなければこの既定のビューを返します。
スクリプトを `raw()` で書くのは、いまのフォームで送る画面（`views.tsx` の `defaultFormPostPage()`）と同じです。

iframe を読み終えてから戻すのは、仕様が、戻すのを RP に知らせ終えた後にすると書いているからです。

> The post-logout
> redirection is performed after the OP has finished notifying the RPs
> that logged in with the OP for that End-User that they are to log out
> the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

この形にした理由は、次のとおりです。

- 戻す先は、iframe と同じページのスクリプトで移ります。302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移ります。
- 移るのは、ウィンドウの `load` の後です。`load` は、ページの中の iframe を読み終えてから起きます。この対応の調べで OIDF Conformance Suite のブラウザ（HtmlUnit）のソースを読んだところ、iframe を読み込むのは `DOMContentLoaded` の後、ウィンドウの `load` の前でした。ページを読む途中のスクリプトや `DOMContentLoaded` で移ると、iframe を読み込む前に移ってしまいます。
- meta refresh と `Refresh` ヘッダーは使いません。同じ調べで、HtmlUnit がその URL の全体を小文字にすると分かりました。`state` の大文字が変わり、Suite の `state` の検査に落ちます。
- 戻す先の URI は、スクリプトの文字列に埋め込まず、リンクの `href` に置いてスクリプトから読みます。hono/jsx は属性の値をエスケープするので（`&` は `&amp;`、`"` は `&quot;` になることを手元で確かめました）、URI の文字で HTML やスクリプトが壊れません。iframe の `src` も同じです。
- 5 秒で待つのをやめるのは、応答しない RP がいても、エンドユーザーをこの画面に留めないためです。
- iframe は `hidden` にします。RP の応答をエンドユーザーに見せる必要がないからです。
- 画面に送信のボタンを置きません。手元の認定計画のブラウザの自動操作は、`/logout` の画面に送信のボタンがあれば押すからです（`tests/conformance/scripts/create-op-config.mjs` の `createLogoutBrowserAutomation()`）。

採らなかった形は、次の 3 つです。

- 画面を `frontchannel-logout` の機能に置く形です。結果を HTTP にする `respond()` は `rp-initiated-logout` の機能にあり、機能のファイルはほかの機能のファイルを import できません（import の境界の lint）。機能が画面を返すフックを、もう一つ足すことになります。この計画の形では、`rp-initiated-logout` だけを有効にした OP にも、使われないビューが残ります。
- フロントチャネルの機能に別のルート（たとえば iframe を並べるページ）を持たせ、ログアウトのエンドポイントからそこへリダイレクトする形です。開く URI と戻す先を、次のリクエストへ Cookie かストアで渡すことになり、ブラウザの往復も一つ増えます。
- いまの完了画面の引数に URI を足す形です。完了画面をアプリが差し替えていると、差し替えたビューが iframe を描かず、RP に知らせないまま完了画面が出ます。新しいメンバーにすれば、差し替えていない間は既定のビューが iframe を描きます。戻す先へ移る画面も、完了画面とは別に要ります。

### Next.js の画面

Next.js の雛形では、`apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.ts` の `respond()` を、Hono の `respond()` と同じに直し、iframe を並べた画面を返す関数を足します。

```ts title="apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.ts（足す関数の計画）"
/**
 * RP のログアウトの URI を、見えない iframe で開く画面の HTML を、Cookie を付けて返す。
 *
 * Hono の `views.tsx` の `defaultLogoutNotificationPage()` と同じ HTML を返す。
 * URI は `escapeHtml()` でエスケープして、`src` と `href` の属性に置く。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec RP-Initiated Logout 1.0 §3
 */
export function logoutNotificationScreen(
  frontchannelLogoutUris: readonly string[],
  redirectTo: string | undefined,
  cookies: readonly string[],
): Response {
  const iframes = frontchannelLogoutUris.map((uri) => `<iframe hidden src="${escapeHtml(uri)}"></iframe>`).join('\n  ');
  const title = redirectTo === undefined ? 'Logged out' : 'Logging out';
  const body = redirectTo === undefined
    ? `<p>You have been logged out.</p>\n  <p>You can close this page.</p>\n  ${iframes}`
    : `${iframes}\n  <p><a id="continue" href="${escapeHtml(redirectTo)}">Continue</a></p>\n  ${CONTINUE_AFTER_LOAD}`;
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>${title}</title></head>
<body>
  <h1>${title}</h1>
  ${body}
</body>
</html>`,
    { cookies },
  );
}
```

`CONTINUE_AFTER_LOAD` は、Hono の `views.tsx` と同じスクリプトの定数を、このファイルに置きます。

`escapeHtml()` は、`_oidc-provider/pages/html.ts` の関数で、`&`、`<`、`>`、`"`、`'` をエスケープします。
ログアウトのルート（`route.ts` と `approve/route.ts`）は、`respond()` を呼ぶだけなので変えません。

### 地図の変更メモとテスト

地図の変更メモ `apps/map/changes/logout-profiles.md` には、足した関数と変えた関数ごとに節を書きます。
このページの分は、`frontchannelLogoutUrisOf`、Hono の `respond` と `renderLogoutNotificationPage`、Next.js の `respond` と `logoutNotificationScreen` です。

テストは、ケースごとに書く予定です。
何を確かめるかは、3 つのケースの「確かめ方」に書きました。

## 検討事項

この方針の下にあるケースは 3 つです。
1 つ目と 2 つ目は「RP の frontchannel_logout_uri を iframe で開く」の箱、3 つ目は「ディスカバリ」の箱のケースです。

1. [ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/)：「セッションを終えたときに、iframe で開く URI を返す」と「ログアウトの画面に iframe を並べる」から出てきた検討です。ログインした RP のすべての URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから戻すことは、Front-Channel Logout 1.0 と RP-Initiated Logout 1.0 が書いていてほかのやり方がないので、仕様どおりと見立てました。画面の作り（見えない iframe、`load` の後のスクリプト、5 秒で待つのをやめること）は、仕様が書いていないところを計画で決め、そのケースで確かめてもらいます。
2. [iframe の URI に付ける iss と sid](./iss-and-sid-parameters/)：「セッションを終えたときに、iframe で開く URI を返す」で `buildFrontChannelLogoutUri()` に渡す値から出てきた検討です。上に引いた条文のとおり、付けるかどうかは OP に任されているので、選ぶ必要があると見立て、2026-12-15 に会話で問い 8 として尋ねました。答えはまだで、推す案は、`frontchannel_logout_session_required` の値によらず、いつも両方を付ける案 A です。
3. [フロントチャネルの discovery の値](./frontchannel-discovery/)：「機能の定義に、ディスカバリの項目と session のフックを書く」の `discovery` から出てきた検討です。`frontchannel_logout_supported` を `true` にすることは仕様が決めていると見立て、`frontchannel_logout_session_supported` の値は問い 8 の答えに従わせました。`claims_supported` に `sid` を足すことも、このケースで決めています。

関数の置き場所（`logout-uris.ts`、画面を `rp-initiated-logout` に置くこと）と、ビューのメンバーの分け方は、OP の振る舞いを変えないので、ケースにせず、上の「実装」に理由と一緒に書きました。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
