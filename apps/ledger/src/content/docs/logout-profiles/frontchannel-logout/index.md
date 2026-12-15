---
title: "フロントチャネルでログアウトを知らせる"
description: 拡張機能 frontchannel-logout に、ディスカバリの値と、セッションを終えたときにログインしたクライアントの frontchannel_logout_uri へ iss と sid を足して返す session.ended のフックを置き、ログアウトのエンドポイントがその URI を見えない iframe に並べた画面を返して、ウィンドウの load の後にスクリプトで戻すようにした実装。
status: implemented
focus: [ frontchannel, discovery ]
prs: [320]
---

## このページを読む目的

Front-Channel Logout 1.0 を、`frontchannel-logout` の機能と、ログアウトのエンドポイントの画面に、どう実装したかを、コードで確かめるためのページです。
OP は、ログアウトのエンドポイントでセッションを終えたときに、そのセッションでログインしたクライアントのうち `frontchannel_logout_uri` を登録したものの URI に、`iss` と `sid` を足します。
ログアウトのエンドポイントは、その URI を見えない iframe に並べた画面を返し、iframe を読み終えてから `post_logout_redirect_uri` へ戻します。
計画から変えたところは「判断してほしいこと」に挙げ、変えた理由は「実装」の各手順に書きました。
読んだ後は、「検討事項」の 3 つのケースを順に読んでください。
最初のケース [ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/) は、どの RP の URI を、どの画面で、いつ開くかを決めています。

## 判断してほしいこと

- iframe を並べる画面を、フロントチャネルの機能ではなく、ログアウトのエンドポイントを持つ `rp-initiated-logout` の機能の画面（Hono の `page.tsx` と `views.tsx`、Next.js の `screens.ts`）に置いた形でよいか。`rp-initiated-logout` だけを有効にした OP にも、使われない画面のコードが残ります。
- その画面を、いまの完了画面の引数を増やさず、アプリが差し替えられる新しいビュー `logoutNotificationPage` にした形でよいか。
- 戻す先へ、ウィンドウの `load` の後か 5 秒後の早いほうで、スクリプトの `location.replace()` で移る形でよいか。
- iframe で開く URI を、ログインしたときに覚えず、ログアウトのときにクライアントの登録（`clientResolver.findClient()`）から読む形でよいか。
- 計画と違う、次の 5 点でよいか。
  - `sid` を、この機能の中で計算せず、base の `endBrowserSession()` が計算して `session.ended` に渡す値を使います。
  - 開く前に URI のスキームを確かめ、`https` と `http` のほかの URI は開きません（`isOpenableFrontchannelLogoutUri()`）。
  - 戻す先へのリンクを、スクリプトが動かないブラウザのための `noscript` の中に置きました。スクリプトは、リンクから戻す先を読まず、JavaScript の文字列にエスケープした戻す先を持ちます（`postLogoutRedirectScript()`）。
  - 戻す先のスキームが `javascript:` などの危険なものなら、スクリプトとリンクに置かず、完了画面と同じ文言を出します（`scriptRedirectTargetOf()`）。
  - 画面の応答に `Referrer-Policy: no-referrer` を付けます。

OP の振る舞いは、3 つのケースで決めました。

- どの RP の URI を、どの画面で、いつ開くかは、[ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/) で、仕様どおりと見立てて実装しました。条文の読み方と、仕様が書いていない画面の作りを、そのケースで確かめてください。
- URI に `iss` と `sid` を付けることは、[iframe の URI に付ける iss と sid](./iss-and-sid-parameters/) で決めました。2026-12-15 に会話で問い 8 として尋ね、人が選んだ案 A のとおりに実装しました。
- ディスカバリに載せる値は、[フロントチャネルの discovery の値](./frontchannel-discovery/) で、仕様どおりと見立てて実装しました。その読み方でよいかを確かめてください。

`frontchannel_logout_uri` を動的クライアント登録で受け付けるときの規則は、このページではなく [登録するログアウトの URI を確かめる](../logout-client-metadata/logout-uri-validation/) が決めています。
設定やデータベースで登録したクライアントの URI を、開く前にどこまで確かめるかは、そのケースで人に尋ねたままです。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「RP の frontchannel_logout_uri を iframe で開く」です。
手前の「セッションを終える」で、ログアウトのエンドポイントはセッションを削除し、そのセッションに記録したクライアントの ID を、機能の `session.ended` に渡します。
この箱は、渡されたクライアントのうち `frontchannel_logout_uri` を登録したクライアントの URI を、ブラウザに iframe で開かせます。
この箱は、この対応で足しました。
後には「post_logout_redirect_uri へ戻すか、ログアウトした画面を出す」が続きます。
その箱の振る舞いは変えていませんが、iframe を開くときは、iframe と同じ画面から戻し、同じ画面に完了の文言を出します。

2 つ目は「ディスカバリ」です。
機能を有効にした OP は、フロントチャネルのログアウトに対応することと、`iss` と `sid` を渡せることを、ディスカバリの文書で知らせます。

手前のページで、次のことが済んでいます。

- [CLI で選べるログアウトの機能を分ける](../cli-features/) は、この機能を、`rp-initiated-logout` を前提にする拡張機能として registry と `features/enabled.ts` に足し、`Feature` に `session` のフックを足しました。
- [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) は、`frontchannel_logout_uri` を、この機能の `config.ts` が `RegisteredClient` に足すメンバーにし、それを読む `frontchannelLogoutUriOf()` と、動的クライアント登録で受け付けるステップ `registerFrontchannelLogoutMetadata()` を、この機能のディレクトリに置きました。
- [ID Token に sid を入れる](../session-id/) は、セッション ID から `sid` を作る `sessionIdClaimOf()` を足し、ID Token に入れました。iframe の URI の `sid` も、同じ関数で作った値です。
- [セッションにログインしたクライアントを記録する](../logged-in-clients/) は、セッションごとにログインしたクライアントを記録し、ログアウトのエンドポイントがセッションを終えたときに、base の `endBrowserSession()` から機能の `session.ended` を呼ぶようにしました。機能が返した URI は、ログアウトの結果 `LogoutOutcome` の `frontchannelLogoutUris` に入ります。
- 前の [バックチャネルでログアウトを知らせる](../backchannel-logout/) は、同じ `session.ended` から、記録したクライアントへログアウトトークンを POST します。

後には、次のページが続きます。

- [check_session_iframe と session_state を出す](../session-management/) は、通知を送らずに、RP が OP の iframe にセッションの変化を尋ねる仕組みを足します。その機能の `session.ended` が返す、ブラウザ状態の Cookie を上書きする Cookie も、このページの画面の応答に付きます。
- [ログアウトの認定計画を手元と CI で走らせる](../conformance/) は、Front-Channel Logout OP の認定計画を足しました。

## 実装

`iss` と `sid` をいつも付ける形は、ケース [iframe の URI に付ける iss と sid](./iss-and-sid-parameters/) で、2026-12-15 に人が選んだ案 A の形です。

機能のディレクトリの apps/hono のファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/` にも、同じ内容で置きました。
2 つの木のファイルの違いが、import の `.js` の拡張子だけであることを、ファイルを比べて確かめました。
この機能はエンドポイントを持たないので、Next.js のルートは足していません。
ログアウトの画面は、Hono と Next.js で作り方が違うので、別々の手順で示します。

### URI を組み立てる純関数を logout-uri.ts に置いた

iframe で開く URI を組み立てる関数は、機能のディレクトリの `logout-uri.ts` にあります。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.ts（buildFrontChannelLogoutUri）"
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
どちらも渡さなければ、登録された URI をそのまま返しますが、案 A の OP はいつも両方を渡すので、この形を使いません。

この関数と、同じファイルの `isRegistrableFrontChannelLogoutUri()` は、この対応の準備で `packages/experimental` に置き、テストと一緒にコミットしていました。
その後、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) で人が選んだ案 A に合わせて、コードとテストを変えずに、この機能のディレクトリへ移しました。
`isRegistrableFrontChannelLogoutUri()` は、動的クライアント登録のステップが使います（[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)）。
純関数にしたのは、`rp-initiated-logout` の機能が要求を読む関数（`end-session-request.ts` など）と同じく、フレームワークに依らないところを一か所でテストするためです。

### 機能の定義を置いた

`frontchannel-logout` の機能の `feature.ts` は、ルートを持たず、ディスカバリの値と `session` のフックだけを持ちます。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/feature.ts"
import { defineFeature } from '../feature.js';
import './config.js';
import { frontchannelLogoutUrisOf } from './logout-uris.js';

/**
 * OpenID Connect Front-Channel Logout 1.0: when the end session endpoint of
 * rp-initiated-logout ends a browser session, the logout page opens the
 * frontchannel_logout_uri of every client that logged in with that session in a
 * hidden iframe, with iss and sid added (logout-uris.ts), and goes to the
 * post_logout_redirect_uri once the iframes have loaded. The ID Tokens of a
 * browser session carry the same sid. A client registers the URI as
 * frontchannelLogoutUri (config.ts), or as frontchannel_logout_uri through POST
 * /register. The feature serves no endpoint of its own: the page is the one of
 * the logout endpoint.
 */
export const frontchannelLogout = defineFeature({
  id: 'frontchannel-logout',
  // Front-Channel Logout 1.0 §3 metadata. The ID Tokens carry sid too (§3, OIDC Discovery 1.0 §3 claims_supported).
  discovery: () => ({
    frontchannel_logout_supported: true,
    frontchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    // Front-Channel Logout 1.0 §3: sid in the ID Tokens, and the clients each session logged into.
    identifiesSessions: true,
    // Front-Channel Logout 1.0 §2 / §3: the logout URIs of the clients of the session, with iss and sid.
    ended: frontchannelLogoutUrisOf,
  },
});
```

`discovery` が返す値は、ディスカバリのエンドポイントが `discoveryOf()` で OP の項目に重ねます。
`claims_supported` は配列なので、OP がもともと載せる claim に `sid` がつながります。
`backchannel-logout` の機能も `sid` を足しますが、`discoveryOf()` は配列の値を重複なくつなぐので、`sid` は一つだけ載ります。
ディスカバリの 3 つの値をどう決めたかは、ケース [フロントチャネルの discovery の値](./frontchannel-discovery/) にあります。

`session.identifiesSessions` を `true` にすると、[ID Token に sid を入れる](../session-id/) の実装で、OP が発行する ID Token に `sid` が入り、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の実装で、セッションにクライアントが記録されます。
`frontchannel_logout_session_supported` を `true` にできるのは、この `sid` が ID Token に入るからです。

`import './config.js'` は、ほかの機能の `feature.ts` と同じく、`RegisteredClient` に足すメンバーを持つ `config.ts` を読み込む行で、計画のコードにはなく、実装で足しました。
`config.ts` は、`RegisteredClient` に `frontchannelLogoutUri` と `frontchannelLogoutSessionRequired` を足すだけで、機能の設定を持ちません。
その形は [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が示しています。
`frontchannelLogoutSessionRequired` は、どの処理も読みません。
案 A では、この値によらず、いつも `iss` と `sid` を付けるからです。

機能がルートを持たないのは、iframe を並べる画面が、ログアウトのエンドポイントの画面だからです（下の「ログアウトの画面に iframe を並べた（Hono）」）。

### 開いてよい URI かを確かめる関数を置いた

クライアントの URI を読む `frontchannelLogoutUriOf()` と同じ `client-metadata.ts` に、iframe で開いてよい URI かを確かめる関数を置きました。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.ts（isOpenableFrontchannelLogoutUri）"
/**
 * URI が、ログアウトの画面が iframe で開いてよい `frontchannel_logout_uri` かを返す。
 *
 * `URL` として読める絶対 URI で、スキームが `https` か `http` のときだけ `true` を返す。
 * `javascript:` などのほかのスキームの URI を iframe の `src` に置くと、OP のオリジンでスクリプトが動きうるからである。
 *
 * 動的クライアント登録で受け付けた値は、登録のステップ（`registerFrontchannelLogoutMetadata()`）がもっと厳しい規則で確かめている。
 * この関数は、登録のときに確かめない、設定やデータベースに登録したクライアントの値も、開く前に止めるために使う。
 * Front-Channel Logout 1.0 §2 のほかの条件（フラグメントがないこと、オリジンがリダイレクト URI のどれかと同じであること）は、ここでは確かめない。
 *
 * @spec OIDC Front-Channel Logout 1.0 §2
 */
export function isOpenableFrontchannelLogoutUri(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  return url.protocol === 'https:' || url.protocol === 'http:';
}
```

`frontchannelLogoutUriOf()` は、静的なクライアントの `frontchannelLogoutUri` と、動的クライアント登録のクライアントの `registrationMetadata.frontchannel_logout_uri` を読み、値がないか、文字列でないか、空の文字列なら `undefined` を返します。
そのコードは、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が示しています。

`isOpenableFrontchannelLogoutUri()` は、計画にはなかった関数です。
動的クライアント登録のステップは URI を確かめてから登録しますが、設定やデータベースに登録したクライアントの値は、どこでも確かめていません。
そのようなクライアントが `javascript:` の URI を持っていると、iframe の `src` に置いたときに、OP のオリジンでスクリプトが動くおそれがあります。
そこで、iframe に置く前に、`https` か `http` の絶対 URI だけを通すようにしました。
フラグメントがないことと、オリジンがリダイレクト URI のどれかと同じであることは、ここでは確かめません。
設定やデータベースで登録したクライアントの値をどこまで確かめるかは、ケース [登録するログアウトの URI を確かめる](../logout-client-metadata/logout-uri-validation/) で人に尋ねたままです。

### セッションを終えたときに、iframe で開く URI を返す

`session.ended` のフックとして呼ばれる関数を、機能のディレクトリに置きました。

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.ts"
import { buildFrontChannelLogoutUri } from './logout-uri.js';
import type { SessionEndedDependencies, SessionEndedInput } from '../feature.js';
import { frontchannelLogoutUriOf, isOpenableFrontchannelLogoutUri } from './client-metadata.js';

/**
 * 終えたセッションにログインしたクライアントのうち、`frontchannel_logout_uri` を登録したクライアントの、iframe で開く URI を返す。
 *
 * ログアウトのエンドポイントがセッションを終えた後に、機能の `session.ended` として呼ばれる。
 * セッションにログインしたクライアント（`input.clientIds`）を、渡された並びのまま `clientResolver.findClient()` で引き、URI（`frontchannelLogoutUriOf()`）を読む。
 * 返す URI もその並びになる。並びは `BrowserSessionStorage.listClients()` が返したもので、決まった順序はない。
 * URI には、登録されたクエリを残したまま、OP の Issuer Identifier を `iss` に、セッションの `sid` を `sid` に足す（`buildFrontChannelLogoutUri()`）。
 * `sid` は、同じセッションで発行した ID Token の `sid` と同じ値である。
 * `iss` と `sid` は、クライアントが登録した `frontchannel_logout_session_required` の値によらず、いつも両方を足す。
 *
 * 見つからないクライアント、`frontchannel_logout_uri` を登録していないクライアント、`https` と `http` のほかのスキームの URI（`isOpenableFrontchannelLogoutUri()`）は飛ばす。
 * セッションの記録は同じクライアントを一つとして持つので、一つのクライアントの URI は一度だけ返る。
 * URI がなければ、空の配列を返す。ログアウトのエンドポイントは、そのとき iframe の画面を出さない。
 * 依存のうち `config` と `clientResolver` だけを、入力のうち `sid` と `clientIds` だけを読む。
 *
 * @spec OIDC Front-Channel Logout 1.0 §2
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function frontchannelLogoutUrisOf(
  deps: Pick<SessionEndedDependencies, 'config' | 'clientResolver'>,
  input: Pick<SessionEndedInput, 'sid' | 'clientIds'>,
): Promise<{ frontchannelLogoutUris: string[] }> {
  const frontchannelLogoutUris: string[] = [];
  for (const clientId of input.clientIds) {
    const client = await deps.clientResolver.findClient(clientId);
    const logoutUri = client === null ? undefined : frontchannelLogoutUriOf(client);
    if (logoutUri === undefined || !isOpenableFrontchannelLogoutUri(logoutUri)) continue;
    frontchannelLogoutUris.push(
      buildFrontChannelLogoutUri({ logoutUri, issuer: deps.config.issuer, sessionId: input.sid }),
    );
  }
  return { frontchannelLogoutUris };
}
```

この関数は、ログアウトのエンドポイントがセッションを削除した後に、base の `endBrowserSession()` から、機能の `session.ended` として呼ばれます。
`session.ended` のフックの型は、依存に `SessionEndedDependencies`（`config`、`clientResolver`、`idTokenSigningKeys`、`outboundFetch`）を、入力に `SessionEndedInput`（`sessionId`、`sid`、`subject`、`clientIds`）を渡します。
この関数は、依存のうち `config` と `clientResolver` だけを、入力のうち `sid` と `clientIds` だけを読むので、その分だけを `Pick` で受け取ります。
受け取る型が狭い関数は、広い値を渡すフックの型に、そのまま入ります。

計画では、この関数が `sessionIdClaimOf()` で `sid` を計算する予定でした。
実装では、`endBrowserSession()` が一度計算して `SessionEndedInput.sid` で渡す値を使います。
バックチャネルの機能も同じ値を使うので、ログアウトトークンの `sid` と iframe の URI の `sid` は、同じ計算の結果になります。
セッション ID そのもの（`sessionId`）は、セッションの Cookie の値なので、OP の外へ出しません。

URI を、ログアウトのときにクライアントの登録から読むのは、ログインの後に RP が URI を登録し直しても、新しい URI を開くためです。
ログインのときに URI をセッションの記録に入れる形は、記録の形（問い 5）を、フロントチャネルのためだけに広げることになるので、採りませんでした。
`ClientResolver` は、クライアントを一つずつ引く `findClient()` しか持たないので、クライアントごとに呼びます。
セッションの記録は同じクライアントを一つとして持つので、一つのクライアントの URI は一度だけ返ります。
URI は `clientIds` の順に並びますが、ストアの `listClients()` はその順を決めていないので、iframe の順も決まっていません。
実装のときの JSDoc は「記録の順に」引くと書いていて、記録した順を返すとは決めていない `listClients()` の契約と食い違っていました。
そこで、実装の後に、上のとおり、渡された並びのまま引き、その並びに決まった順序はないと書くように直しました。
Next.js の `_oidc-provider/features/frontchannel-logout/logout-uris.ts` も、同じように直しました。

見つからないクライアントと、URI を持たないクライアントと、`isOpenableFrontchannelLogoutUri()` に通らない URI は、飛ばして次のクライアントへ進みます。
エラーを投げずに飛ばすのは、`endBrowserSession()` が、`session.ended` が投げた機能の結果をすべて捨てるからです。
投げると、一つのクライアントの URI のために、ほかのクライアントの iframe も開かなくなります。

### ログアウトの画面に iframe を並べた（Hono）

ログアウトのエンドポイントの 2 つのステップ（`processEndSessionRequest()` と `approveLogout()`）は、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の実装で、`redirect` と `completed` の結果に `frontchannelLogoutUris` を入れます。
その結果を HTTP にするのは、`rp-initiated-logout` の機能の `page.tsx` の `respond()` です。
URI が一つ以上あるときだけ、iframe を並べた画面を返すように直しました。

```diff lang="tsx" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx（respond）"
   if (outcome.kind === 'redirect') {
+    if (outcome.frontchannelLogoutUris.length > 0) {
+      // RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。
+      // 302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移る。
+      // 危険なスキームの戻り先は、スクリプトとリンクに置かない（OP のオリジンでスクリプトが動くため）。
+      return withCookies(
+        renderLogoutNotificationPage(c, {
+          frontchannelLogoutUris: outcome.frontchannelLogoutUris,
+          redirectTo: scriptRedirectTargetOf(outcome.location),
+        }),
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

URI がないときは、いまと同じに 302 か完了画面を返すので、フロントチャネルの機能を有効にしない OP の応答は変わりません。
URI があるときは、結果の Cookie（セッションの Cookie を消す Cookie と、機能が返した Cookie）を、iframe の画面の応答に付けます。
`scriptRedirectTargetOf()` は、戻す先のスキームを確かめる関数で、次の手順で示します。

`renderLogoutNotificationPage()` は、いまの `renderLogoutCompletedPage()` と同じく、`logoutViews()` でビューを選んで `renderView()` に渡す関数で、`page.tsx` に足しました。

```tsx title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx（renderLogoutNotificationPage）"
/**
 * RP のログアウトの URI を iframe で開く画面の HTML を返す。
 *
 * 終えたセッションのクライアントが、フロントチャネルのログアウトの URI を登録していたときに、リダイレクトや完了画面の代わりに出す画面である（OIDC Front-Channel Logout 1.0 §3）。
 * ビューは `logoutViews()` で選ぶので、アプリが差し替えたビューがあればそれを使う。
 *
 * レスポンスには `Referrer-Policy: no-referrer` を付ける。
 * この画面の URL は `/logout?id_token_hint=...` のことがあり、ブラウザの既定のポリシーによっては、iframe で開くほかの RP の URI や戻り先へ、その URL が `Referer` で送られてしまう。
 * ヘッダーで付けるので、アプリが差し替えたビューでも送られない。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export function renderLogoutNotificationPage(c: any, params: LogoutNotificationPageParams): Response {
  const views = logoutViews(c);
  return renderView(<views.logoutNotificationPage {...params} />, {
    headers: { 'Referrer-Policy': 'no-referrer' },
  });
}
```

`Referrer-Policy: no-referrer` は、計画になく、実装のレビューで足しました。
iframe の画面は、`id_token_hint` を付けた `GET /logout` の応答になることがあり、その URL には、ログアウトを求めた RP の ID Token が入っています。
ブラウザの参照元のポリシーが、ほかのオリジンへも URL の全体を送る設定だと、iframe で開くほかの RP と戻す先に、その URL が `Referer` で届きます。
これまでのログアウトのエンドポイントは、302 か、ほかのオリジンのものを読み込まない画面を返していたので、この画面で初めて起きることです。
iframe ごとに `referrerpolicy` の属性を付ける形は、採りませんでした。
属性は、アプリが差し替えたビューと、スクリプトやリンクで戻す先へ移るときには効かないからです。

ビューは、`rp-initiated-logout` の機能の `views.tsx` に足しました。

```tsx title="apps/hono/src/oidc-provider/features/rp-initiated-logout/views.tsx（足したビュー）"
/**
 * Parameters of the page shown after a logout when clients of the ended
 * session registered a front-channel logout URI (OIDC Front-Channel Logout
 * 1.0 §3). Like the completed screen, it shows no End-User or client
 * identifier.
 */
export interface LogoutNotificationPageParams {
  /** The logout URIs to open, one hidden iframe each, with their iss and sid already added. */
  frontchannelLogoutUris: readonly string[];
  /**
   * The post_logout_redirect_uri (state appended) to go to once the iframes
   * have loaded. Omitted: no redirect applies, so the page says the End-User
   * is logged out, as the completed screen does. The logout endpoint also
   * omits a target whose scheme is a dangerous one such as javascript:
   * (scriptRedirectTargetOf() of redirect-script.ts), so a view may put it
   * into a script or a link as it is.
   */
  redirectTo?: string;
}

declare module '../../views.js' {
  interface Views {
    /** (RP-Initiated Logout 1.0 §2): render the logout confirmation screen */
    logoutConfirmationPage?(params: LogoutConfirmationPageParams): ViewResult;
    /** (RP-Initiated Logout 1.0): render the logged-out screen */
    logoutCompletedPage?(params: LogoutCompletedPageParams): ViewResult;
    /**
     * (OIDC Front-Channel Logout 1.0 §3): render the page that opens the
     * front-channel logout URIs in iframes after a logout, then goes to
     * redirectTo or says the End-User is logged out
     */
    logoutNotificationPage?(params: LogoutNotificationPageParams): ViewResult;
  }
}

/**
 * RP のログアウトの URI を見えない iframe で開く画面を描画する。
 *
 * URI ごとに `hidden` の iframe を一つ置く。
 * `redirectTo` があれば、ウィンドウの `load`（iframe を読み終えた後）か 5 秒後の早いほうで、スクリプトがそこへ移る（`postLogoutRedirectScript()`）。
 * スクリプトが動かないブラウザのために、`noscript` の中に `redirectTo` へのリンクを置く。
 * `redirectTo` がなければ、完了画面と同じ文言を出し、iframe を並べる。
 * URI と `redirectTo` は hono/jsx が属性の値としてエスケープするので、URI の文字で HTML が壊れない。
 * 送信のボタンは置かない。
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
      <noscript>
        <p><a href={params.redirectTo}>Continue</a></p>
      </noscript>
      {/* postLogoutRedirectScript() はスクリプトの文字列として安全な形に URI をエスケープするので、raw() に渡せる。 */}
      {raw(postLogoutRedirectScript(params.redirectTo))}
    </Layout>
  );
}
```

`logoutViews()` は、確認画面と完了画面に加えて、`logoutNotificationPage` も、アプリが `views` オプションで差し替えていればそのビューを、なければこの既定のビューを返すようにしました。
スクリプトを `raw()` で書くのは、フォームで送る画面（base の `views.tsx` の `defaultFormPostPage()`）と同じ形です。

iframe を読み終えてから戻すのは、仕様が、戻すのを RP に知らせ終えた後にすると書いているからです。

> The post-logout
> redirection is performed after the OP has finished notifying the RPs
> that logged in with the OP for that End-User that they are to log out
> the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

この形にした理由は、次のとおりです。

- 戻す先へは、iframe と同じページのスクリプトで移ります。302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移ります。
- 移るのは、ウィンドウの `load` の後です。`load` は、ページの中の iframe を読み終えてから起きます。この対応の調べで OIDF Conformance Suite のブラウザ（HtmlUnit）のソースを読んだところ、iframe を読み込むのは `DOMContentLoaded` の後、ウィンドウの `load` の前でした。ページを読む途中のスクリプトや `DOMContentLoaded` で移ると、iframe を読み込む前に移ってしまいます。
- meta refresh と `Refresh` ヘッダーは使いません。同じ調べで、HtmlUnit がその URL の全体を小文字にすると分かりました。`state` の大文字が変わり、Suite の `state` の検査に落ちます。
- 5 秒で待つのをやめるのは、応答しない RP がいても、エンドユーザーをこの画面に留めないためです。
- iframe は `hidden` にします。RP の応答をエンドユーザーに見せる必要がないからです。
- 画面に送信のボタンを置きません。手元の認定計画のブラウザの自動操作は、`/logout` の画面に送信のボタンがあれば押すからです（`tests/conformance/scripts/create-op-config.mjs` の `createLogoutBrowserAutomation()`）。
- 戻す先へのリンクは、`noscript` の中に置きました。計画では、見えるリンクを置き、スクリプトがそのリンクの `href` を読む形でした。実装では、Hono のビューと Next.js の画面が同じスクリプトの関数を使い、その関数が戻す先を文字列として持つので（次の手順）、リンクはスクリプトが動かないブラウザのためだけに置きます。
- iframe の `src` とリンクの `href` は、hono/jsx が属性の値としてエスケープします。`&` が `&amp;` に、`"` が `&quot;` になることを、`views.test.tsx` と `page.test.tsx` が確かめています。

採らなかった形は、次の 3 つです。

- 画面を `frontchannel-logout` の機能に置く形です。結果を HTTP にする `respond()` は `rp-initiated-logout` の機能にあり、機能のファイルはほかの機能のファイルを import できません（import の境界の lint）。機能が画面を返すフックを、もう一つ足すことになります。選んだ形では、`rp-initiated-logout` だけを有効にした OP にも、使われないビューが残ります。
- フロントチャネルの機能に別のルート（たとえば iframe を並べるページ）を持たせ、ログアウトのエンドポイントからそこへリダイレクトする形です。開く URI と戻す先を、次のリクエストへ Cookie かストアで渡すことになり、ブラウザの往復も一つ増えます。
- いまの完了画面の引数に URI を足す形です。完了画面をアプリが差し替えていると、差し替えたビューが iframe を描かず、RP に知らせないまま完了画面が出ます。新しいメンバーにすれば、差し替えていない間は既定のビューが iframe を描きます。戻す先へ移る画面も、完了画面とは別に要ります。

### 戻す先へ移るスクリプトと、危険な戻り先を外す関数を置いた

戻す先へ移るスクリプトと、戻す先を確かめる関数は、`rp-initiated-logout` の機能の `redirect-script.ts` に置きました。
Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/redirect-script.ts` も同じ内容で、Hono のビューと Next.js の画面が、同じ関数でスクリプトを作ります。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.ts"
/**
 * The script of the logout page that opens the front-channel logout URIs of the
 * clients (OIDC Front-Channel Logout 1.0 §3) and then returns to the
 * post_logout_redirect_uri (RP-Initiated Logout 1.0 §3). The Hono view
 * (views.tsx) and the Next.js screen (screens.ts of the logout route) put the
 * same script into their page, and both logout endpoints pass the redirect
 * target through scriptRedirectTargetOf() before the page gets it.
 */

/**
 * The schemes the logout page never navigates to by script or by link: the
 * same set as core's validateRegisteredRedirectUris() rejects for a
 * redirect_uri (OAuth 2.0 Security BCP, RFC 8252 §8.5), as URL.protocol
 * writes them (lowercase, with the colon).
 */
const SCRIPT_UNSAFE_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:']);

/**
 * ログアウトの画面がスクリプトとリンクで移ってよい戻り先なら `location` を、移ってはならないなら `undefined` を返す。
 *
 * `location` を `URL` で読み、スキームが `javascript:`、`data:`、`file:`、`vbscript:`、`blob:` のどれかか、`URL` で読めないときに `undefined` を返す。
 * スキームの組は、core の `validateRegisteredRedirectUris()` が `redirect_uri` に禁じる危険なスキームと同じである（OAuth 2.0 Security BCP、RFC 8252 §8.5）。
 * `javascript:` の戻り先を `location.replace()` やリンクに置くと、そのスクリプトが OP のオリジンで動くからである。
 * 302 の `Location` ヘッダーなら、ブラウザは `javascript:` の URL へ移らないので、この確かめは要らない。
 * `POST /register` は危険なスキームの `post_logout_redirect_uris` を断るが、設定やデータベースで登録したクライアントの値は確かめられていないので、画面に渡す前にここで確かめる。
 * スキームは先頭の文字列ではなく `URL` の `protocol` で比べるので、前後の空白やスキームの中のタブで比較をすり抜けない。
 * `com.example.app:/logout` のようなネイティブアプリの独自スキームは、危険なスキームではないので `location` を返す。
 *
 * @spec RP-Initiated Logout 1.0 §3
 * @spec OAuth 2.0 Security BCP
 * @spec RFC 8252 §8.5
 */
export function scriptRedirectTargetOf(location: string): string | undefined {
  let protocol: string;
  try {
    protocol = new URL(location).protocol;
  } catch {
    return undefined;
  }
  return SCRIPT_UNSAFE_SCHEMES.has(protocol) ? undefined : location;
}

/**
 * ウィンドウの `load` か 5 秒後の早いほうで、一度だけ `redirectTo` へ移るスクリプトの `<script>` 要素を、HTML の文字列で返す。
 *
 * ウィンドウの `load` は、ページの中の iframe を読み終えてから起きるので、RP のログアウトの URI を開いてから戻せる（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。
 * 5 秒で待つのをやめるのは、応答しない RP がいても、エンドユーザーをこの画面に留めないためである。
 * 移るのは `location.replace()` で、ブラウザの履歴にこの画面を残さない。
 * meta refresh と `Refresh` ヘッダーは使わない。OIDF Conformance Suite のブラウザ（HtmlUnit）が、その URL を小文字にして `state` を変えてしまうからである。
 *
 * `redirectTo` は `JSON.stringify()` で JavaScript の文字列にし、`<`、`>`、`&`、U+2028、U+2029 を `\u` のエスケープに置き換えてから埋め込む。
 * そのため、URI の文字で `<script>` 要素が閉じたり、スクリプトが壊れたりしない。
 * スクリプトは、古いブラウザ（HtmlUnit を含む）でも動くように ES5 の構文だけで書く。
 *
 * @spec RP-Initiated Logout 1.0 §3
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export function postLogoutRedirectScript(redirectTo: string): string {
  const target = JSON.stringify(redirectTo)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return (
    '<script>(function () {' +
    ' var done = false;' +
    ' function go() { if (done) { return; } done = true; window.location.replace(' + target + '); }' +
    " window.addEventListener('load', go);" +
    ' window.setTimeout(go, 5000);' +
    ' })();</script>'
  );
}
```

`postLogoutRedirectScript()` は、ウィンドウの `load` と 5 秒の時計の両方に同じ関数 `go()` を掛け、`done` の印で、先に来たほうの一度だけ移ります。
戻す先は、`JSON.stringify()` で JavaScript の文字列にしてから、`<`、`>`、`&`、U+2028、U+2029 を `\u` のエスケープに置き換えて埋め込みます。
`</script>` を含む URI でも `<script>` 要素が閉じず、文字列の中で行が切れることもありません。
計画では、スクリプトの定数がリンクの `href` を読む形でしたが、戻す先をスクリプトに埋め込む形にしたので、Next.js の画面もこの関数を使えます。
ES5 の構文だけで書いたのは、Suite のブラウザ（HtmlUnit）でも動かすためです。

`scriptRedirectTargetOf()` は、計画になく、実装のレビューで足した関数です。
レビューで、次のことが分かりました。
ログアウトの結果の戻す先は、登録された `post_logout_redirect_uris` の値に `state` を足したものです。
動的クライアント登録は危険なスキームの値を断りますが、設定やデータベースで登録したクライアントの値は確かめていません。
302 の `Location` ヘッダーなら、ブラウザは `javascript:` の URL へ移りません。
iframe の画面では、戻す先がスクリプトの `location.replace()` とリンクに入るので、`javascript:` の戻す先は OP のオリジンでスクリプトとして動きます。
そこで、2 つのログアウトのエンドポイント（Hono と Next.js の `respond()`）が、iframe の画面に戻す先を渡す前に、この関数を通すようにしました。
危険なスキームなら `undefined` を返すので、画面は戻す先へ移らず、完了画面と同じ文言を出します。
スキームの組は、core の `validateRegisteredRedirectUris()` が `redirect_uri` に禁じる組と同じです。
core はその組を外に出していないので、同じ 5 つをこのファイルに書きました。
iframe の画面を出さないとき（302 を返すとき）には、この関数を通しません。

### Next.js の画面

Next.js の雛形では、`apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.ts` の `respond()` を、Hono の `respond()` と同じに直しました。

```diff lang="ts" title="apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.ts（respond）"
   if (outcome.kind === 'redirect') {
+    if (outcome.frontchannelLogoutUris.length > 0) {
+      // RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。
+      // 302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移る。
+      // 危険なスキームの戻り先は、スクリプトとリンクに置かない（OP のオリジンでスクリプトが動くため）。
+      return logoutNotificationScreen(
+        outcome.frontchannelLogoutUris,
+        scriptRedirectTargetOf(outcome.location),
+        outcome.cookies,
+      );
+    }
     // 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。
     // `state` はすでに付いている。
     return redirectWithCookies(outcome.location, outcome.cookies);
   }
+  if (outcome.frontchannelLogoutUris.length > 0) {
+    return logoutNotificationScreen(outcome.frontchannelLogoutUris, undefined, outcome.cookies);
+  }
   return completedScreen(outcome.cookies);
```

iframe を並べた画面は、同じファイルに足した `logoutNotificationScreen()` が返します。

```ts title="apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.ts（logoutNotificationScreen）"
/**
 * RP のログアウトの URI を見えない iframe で開く画面の HTML を、Cookie を付けて返す。
 *
 * URI ごとに `hidden` の iframe を一つ置く。
 * `redirectTo` があれば、ウィンドウの `load`（iframe を読み終えた後）か 5 秒後の早いほうで、スクリプトがそこへ移る（`postLogoutRedirectScript()`）。
 * スクリプトが動かないブラウザのために、`noscript` の中に `redirectTo` へのリンクを置く。
 * `redirectTo` がなければ、完了画面と同じ文言を出し、iframe を並べる。
 * URI と `redirectTo` は `escapeHtml()` でエスケープして属性に置くので、URI の文字で HTML が壊れない。
 * 送信のボタンは置かない。
 * Hono の雛形の `views.tsx` の `defaultLogoutNotificationPage()` と同じ画面である。
 *
 * レスポンスには `Referrer-Policy: no-referrer` を付ける。
 * この画面の URL は `/logout?id_token_hint=...` のことがあり、ブラウザの既定のポリシーによっては、iframe で開くほかの RP の URI や戻り先へ、その URL が `Referer` で送られてしまう。
 * Hono の雛形の `renderLogoutNotificationPage()` も同じヘッダーを付ける。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec RP-Initiated Logout 1.0 §3
 */
export function logoutNotificationScreen(
  frontchannelLogoutUris: readonly string[],
  redirectTo: string | undefined,
  cookies: readonly string[],
): Response {
  const headers = { 'Referrer-Policy': 'no-referrer' };
  const iframes = frontchannelLogoutUris
    .map((uri) => `  <iframe hidden src="${escapeHtml(uri)}"></iframe>\n`)
    .join('');
  if (redirectTo === undefined) {
    return htmlResponse(
      `<!DOCTYPE html>
<html>
<head><title>Logged out</title></head>
<body>
  <h1>Logged out</h1>
  <p>You have been logged out.</p>
  <p>You can close this page.</p>
${iframes}</body>
</html>`,
      { cookies, headers },
    );
  }
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Logging out</title></head>
<body>
  <h1>Logging out</h1>
${iframes}  <noscript><p><a href="${escapeHtml(redirectTo)}">Continue</a></p></noscript>
  ${postLogoutRedirectScript(redirectTo)}
</body>
</html>`,
    { cookies, headers },
  );
}
```

`escapeHtml()` は、`_oidc-provider/pages/html.ts` の関数で、`&`、`<`、`>`、`"`、`'` をエスケープします。
スクリプトは、Hono と同じ `postLogoutRedirectScript()` で作ります。
計画では、スクリプトの定数をこのファイルにも置く予定でしたが、同じ関数を使うようにしたので、2 つの雛形のスクリプトが食い違いません。
ログアウトのルート（`route.ts` と `approve/route.ts`）は、`respond()` を呼ぶだけなので変えていません。

### テストと変更メモ

テストは、次のファイルに書きました。
何を確かめるかは、3 つのケースの「確かめ方」に書きました。

- `apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts`：機能の定義の形、ディスカバリの値、`session` のフック。ログアウトのエンドポイントにリクエストを送り、iframe の画面に `iss` と `sid` を付けた URI が並ぶことも確かめます。
- `apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts`：`frontchannelLogoutUrisOf()` が返す URI と、飛ばすクライアント。
- `apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts`：`frontchannelLogoutUriOf()` と `isOpenableFrontchannelLogoutUri()`。
- `apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uri.test.ts`：`buildFrontChannelLogoutUri()` と `isRegistrableFrontChannelLogoutUri()`。`packages/experimental` の `src/frontchannel-logout/logout-uri.test.ts` から、テストの名前を変えずに移しました。
- `apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx`、`views.test.tsx`、`redirect-script.test.ts`：iframe の画面、既定のビュー、スクリプトと `scriptRedirectTargetOf()`。`page.test.tsx` は、`vi.hoisted` と `vi.mock` で `features/enabled.ts` を差し替え、URI を返す機能をテストごとに置きます。
- `apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.test.ts`：Next.js の `respond()` と `logoutNotificationScreen()`。
- Next.js の `_oidc-provider/features/frontchannel-logout/` の `feature.test.ts`、`logout-uris.test.ts`、`client-metadata.test.ts`、`logout-uri.test.ts`：Hono の同じ名前のテストと同じことを確かめます。ただし、`feature.test.ts` には、ログアウトのエンドポイントにリクエストを送るテストがありません。Next.js のテストの支えには、ブラウザのセッションでログインする関数がないからです。
- 動的クライアント登録のステップのテスト（`steps/validate-frontchannel-logout-metadata.test.ts`）は、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) のケースが名指しています。

この機能を有効にした apps では、既にあるテストの期待も変わりました。
ディスカバリのエンドポイントのテスト（`endpoints/discovery/pipeline.test.ts`）は、2 つの値と `claims_supported` の `sid` を期待します。
動的クライアント登録のテストは、201 の応答の `frontchannel_logout_session_required: false` を期待します。

この記録を書くときに、`apps/hono` で `features/frontchannel-logout` の 4 つのテストファイル、`page.test.tsx`、`views.test.tsx`、`redirect-script.test.ts`、`endpoints/discovery` のテストを走らせ、11 のファイルの 107 のテストが通ることを確かめました。
`apps/nextjs` では `screens.test.ts` と `features/frontchannel-logout` の 3 つのテストファイルの 30 のテストが、`packages/experimental` では `src/frontchannel-logout` の 7 のテストが通りました。
`logout-uri.ts` を機能のディレクトリへ移した後に、同じ範囲を走らせ直しました。
`apps/hono` では、移した `logout-uri.test.ts` を加えた 12 のファイルの 114 のテストが、`apps/nextjs` では、同じテストを加えた 5 つのファイルの 37 のテストが通りました。
tests/e2e には、フロントチャネルのログアウトのテストはありません。
OIDF Conformance Suite の Front-Channel Logout OP の認定計画は、[ログアウトの認定計画を手元と CI で走らせる](../conformance/) が、サンプル `hono-cloudflare` で走らせられるようにしました。
2026-12-15 に、この実装の OP で認定計画を手元で走らせると、2 つのモジュールは、6 つの `response_type` のどれでも PASSED になりました。
CI では、まだ走らせていません。

関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` に、Hono と Next.js のそれぞれの関数の節として書きました。
このページの分は、`frontchannelLogoutUriOf`、`isOpenableFrontchannelLogoutUri`、`frontchannelLogoutUrisOf`、`registerFrontchannelLogoutMetadata`、`registeredValueOf`、`invalidClientMetadata`、`renderLogoutNotificationPage`、`defaultLogoutNotificationPage`、`logoutViews`、`respond`、`logoutNotificationScreen`、`postLogoutRedirectScript`、`scriptRedirectTargetOf`、`buildFrontChannelLogoutUri`、`isRegistrableFrontChannelLogoutUri` です。
機能を registry に足すこと、changeset、ライブラリのドキュメントのページ（`docs/library-document/src/content/docs/guides/frontchannel-logout.md`）は、[CLI で選べるログアウトの機能を分ける](../cli-features/) に書かれています。

## 検討事項

この方針の下にあるケースは 3 つです。
1 つ目と 2 つ目は「RP の frontchannel_logout_uri を iframe で開く」の箱、3 つ目は「ディスカバリ」の箱のケースです。

1. [ログアウトの画面で、RP のログアウトの URI を iframe で開く](./logout-iframes/)：上の「セッションを終えたときに、iframe で開く URI を返す」と「ログアウトの画面に iframe を並べた（Hono）」から出てきた検討です。ログインした RP のすべての URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから戻すことは、Front-Channel Logout 1.0 と RP-Initiated Logout 1.0 が書いていてほかのやり方がないので、仕様どおりと見立て、合意を待たずに実装しました。画面の作り（見えない iframe、`load` の後のスクリプト、5 秒で待つのをやめること）と、実装で足した確かめ（開く URI のスキーム、危険な戻り先、`Referrer-Policy`）は、仕様が書いていないところを決めたものなので、そのケースで確かめてもらいます。
2. [iframe の URI に付ける iss と sid](./iss-and-sid-parameters/)：上の「セッションを終えたときに、iframe で開く URI を返す」で `buildFrontChannelLogoutUri()` に渡す値から出てきた検討です。上に引いた条文のとおり、付けるかどうかは OP に任されているので、選ぶ必要があると見立てました。2026-12-15 に会話で問い 8 として尋ね、人は、`frontchannel_logout_session_required` の値によらず、いつも両方を付ける案 A を選びました。そのとおりに実装しました。
3. [フロントチャネルの discovery の値](./frontchannel-discovery/)：上の「機能の定義を置いた」の `discovery` から出てきた検討です。`frontchannel_logout_supported` を `true` にすることは仕様が決めていると見立てました。`frontchannel_logout_session_supported` は、問い 8 で選ばれた案 A のとおり `iss` と `sid` を付けるので `true` にし、`claims_supported` に `sid` を足しました。合意を待たずに実装しました。

関数の置き場所（`logout-uris.ts`、画面を `rp-initiated-logout` に置くこと、`redirect-script.ts`）と、ビューのメンバーの分け方は、OP の振る舞いを変えないので、ケースにせず、上の「実装」に理由と一緒に書きました。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) の案 A に合わせて、`buildFrontChannelLogoutUri()` と `isRegistrableFrontChannelLogoutUri()` を `packages/experimental` からこの機能の `logout-uri.ts` へ移し、機能のコメントから実験的な機能だという断り書きを消した。振る舞いは変えていない。
