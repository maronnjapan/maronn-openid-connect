---
title: "check_session_iframe と session_state を出す"
description: 実験的な機能 session-management が、成功の認可レスポンスに session_state とブラウザ状態の Cookie を付け、check_session_iframe のページと送り主のオリジンを確かめるルートを持ち、ログアウトでブラウザ状態を書き換え、ディスカバリに check_session_iframe を載せる計画。
status: proposed
focus: [response, check, discovery, endSession]
---

## このページを読む目的

Session Management 1.0 を、どのファイルにどう足すかを、コードで確かめるためのページです。
Session Management では、OP は RP にログアウトを知らせません。
代わりに、成功の認可レスポンスに `session_state` を付け、RP のページに埋め込まれた OP の iframe（check_session_iframe）が、セッションが変わったかを RP に答えます。
`session_state` を計算する純関数は、もう `packages/experimental` にあります。
ほかのコードは計画で、ブラウザ状態の Cookie と iframe のスクリプトは問い 9 の答えで形が変わるので、答えを待ってから実装します。
読んだ後は、「検討事項」の 4 つのケースを順に読んでください。

## 判断してほしいこと

- `session_state` とブラウザ状態の Cookie を、`Feature` の `session.authorizationResponse` のフックで返し、base が成功の認可レスポンスを組み立てる場所でそれを足す形でよいか。
- check_session_iframe のページ（`/session/check`）と、メッセージの送り主のオリジンを確かめるルート（`/session/check/origin`）を、機能のルートとして持つ形でよいか。この形では、iframe がメッセージごとにサーバーへオリジンを尋ねます。
- iframe のスクリプトを ES5 の構文だけで書き、SHA-256 をスクリプトに埋め込む形でよいか。
- [CLI で選べるログアウトの機能を分ける](../cli-features/) の計画どおり、この機能も `session.identifiesSessions` を `true` にする形でよいか。Session Management 1.0 の写しには `sid` が出てこず、推す案 A では、この機能のコードも `sid` とログインしたクライアントの記録を読みません。`false` にすると、`session-management` だけを有効にした OP では、ID Token に `sid` が入らず、クライアントも記録されません。

OP の振る舞いは、4 つのケースで決めます。

- ブラウザ状態の置き場所は、[OP のブラウザ状態の置き場所](./browser-state-cookie/) で選んでください。2026-12-15 に問い 9 として尋ね、サードパーティの Cookie を拒むブラウザで動かないところが気になると返されたので、同じ日に案を出し直しました。答えはまだです。
- エラーの応答に `session_state` を付けるかは、[エラーの応答の session_state](./session-state-in-error/) で選んでください。問い 9 の後半として尋ね、答えはまだです。
- 成功の応答に付けることは [成功の応答に session_state を付ける](./session-state-in-response/) で、iframe の返事とディスカバリの値は [check_session_iframe の応答](./check-session-iframe/) で、仕様どおりと見立てました。その読み方でよいかを確かめてください。

## いま見ているところ

図の 4 つの箱を扱います。

- 「認可レスポンスを返す」：成功の認可レスポンスに `session_state` を付け、同じ応答にブラウザ状態の Cookie を付けます。手前の「セッションにログインしたクライアントを記録する」で、OP はトークンを渡すクライアントを記録しています。
- 「RP が check_session_iframe でセッションが変わったかを確かめる」：この対応で足すエンドポイントです。RP のページに埋め込まれた OP の iframe が、ブラウザ状態の Cookie から `session_state` を計算し直し、`changed` か `unchanged` を返します。
- 「セッションを終える」：ログアウトのエンドポイントがセッションを終えると、機能の `session.ended` が呼ばれます。この機能は、そこでブラウザ状態を書き換える Cookie を返します。
- 「ディスカバリで、ログアウトの方式を知らせる」：iframe の URL を `check_session_iframe` として載せます。

前後のページとは、次のようにつながります。

- `Feature` の `session` のフックの型と `identifiesSessionsOf()` は、機能の分け方のページが決めます。このページは、そのうち `authorizationResponse` の中身と、それを読む base の関数を決めます：[CLI で選べるログアウトの機能を分ける](../cli-features/)
- `session.ended` を呼ぶ `endBrowserSession()` と、返った Cookie をログアウトの応答に付ける部分は、クライアントの記録のページが決めます：[セッションにログインしたクライアントを記録する](../logged-in-clients/)
- `sid` は、`sid` のページの `sessionIdClaimOf()` が、ブラウザのセッション ID から作ります。案 B では、ブラウザ状態の値にその `sid` を使います。推す案 A では、同じセッション ID から、`sid` とは別の値を作ります：[ID Token に sid を入れる](../session-id/)
- 前のページは、通知を送る方式の一つとして、RP のログアウトの URI を iframe で開きます。その画面の応答にも、この機能の `session.ended` が返す Cookie が付きます：[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)
- 次のページは、Session OP の認定計画を走らせます：[ログアウトの認定計画を手元と CI で走らせる](../conformance/)

## 実装

まだ実装していません。
いまあるのは、`packages/experimental` の、`session_state` を計算する純関数とそのテストです。
機能の定義、2 つのルート、iframe のスクリプト、ブラウザ状態の Cookie は、問い 9 の答えで形が変わるので、答えの後に実装します。
以下の計画は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で推す案 A と、ケース [エラーの応答の session_state](./session-state-in-error/) で推す案 A の形で書いています。

Next.js の雛形（`apps/nextjs/src/app/_oidc-provider/`）の同じファイルにも、同じ変更を加えます。

### session_state を計算する純関数は packages/experimental に置いた

`session_state` の式は、先に `packages/experimental` に置き、テストも書きました。
機能のコードは、`@maronn-openid-connect/experimental/session-management` から読みます。

```ts title="packages/experimental/src/session-management/session-state.ts（computeSessionState と originOf）"
/**
 * `session_state` を返す。
 *
 * 値は、`client_id`、オリジン、OP のブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 を 16 進数で表し、`.` とソルトを続けたものである。
 * Session Management 1.0 §2 は、Client ID、オリジン、OP のユーザーエージェントの状態をソルト付きで暗号学的にハッシュすることを示し、§3.2 はその計算の例を示している。
 * 値は空白を含んではならない（§2 の MUST NOT）ので、ソルトに空白があれば `TypeError` を投げる。
 *
 * @param options.clientId 応答を受け取るクライアントの `client_id`
 * @param options.origin 応答を受け取るリダイレクト URI のオリジン（`originOf()`）
 * @param options.browserState OP のブラウザ状態。check_session_iframe が読む Cookie と同じ値にする
 * @param options.salt 応答ごとに作るソルト
 * @spec OIDC Session Management 1.0 §2
 * @spec OIDC Session Management 1.0 §3.2
 */
export async function computeSessionState(options: {
  clientId: string;
  origin: string;
  browserState: string;
  salt: string;
}): Promise<string> {
  const { clientId, origin, browserState, salt } = options;
  if (/\s/.test(salt) || salt.includes('.')) {
    throw new TypeError('The salt of a session_state contains no space and no period');
  }
  const input = `${clientId} ${origin} ${browserState} ${salt}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex}.${salt}`;
}

/**
 * URI のオリジン（RFC 6454 §4）を返す。
 *
 * `https://rp.example:8443/cb?x=1` なら `https://rp.example:8443` を返し、既定のポートは省く。
 * Session Management 1.0 §2 は、`session_state` のオリジンに、認可の応答のオリジンを RFC 6454 §4 の方法で使えるとしている。
 * 解析できない URI や、`http` と `https` 以外のスキームでは `null` を返す。
 *
 * @param uri リダイレクト URI など、オリジンを求める URI
 * @spec OIDC Session Management 1.0 §2
 */
export function originOf(uri: string): string | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return url.origin;
}
```

`computeSessionState()` は、`client_id`、オリジン、ブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 を 16 進数で表し、`.` とソルトを続けます。
SHA-256 は、標準の Web Crypto API（`crypto.subtle.digest()`）で計算します。
ソルトに空白か `.` があれば、`TypeError` を投げます。
`session_state` は空白を含めない値で、iframe は `.` の後をソルトとして読むからです。

> It MUST NOT contain the space (" ") character.
>
> — OIDC Session Management 1.0 §2

`originOf()` は、redirect_uri のオリジンを、既定のポートを省いて返します。
ブラウザの `postMessage` で iframe に届く `e.origin` も、既定のポートを省いた形なので、サーバーと iframe の計算が揃います。
`http` と `https` 以外のスキームや解析できない URI では、`null` を返します。

純関数にしたのは、ほかの実験的な機能と同じく、フレームワークに依らない式を一か所に置いてテストするためです。
iframe のスクリプトは、この関数を import できないので、同じ式を ES5 で書き直します（下の「check_session_iframe のページと、オリジンを確かめるルート」）。
両方が同じ値を出すことは、テストで確かめる計画です。

### 機能の定義に、ルート、ディスカバリ、session のフックを書く

`session-management` の機能の `feature.ts` は、2 つのルート、ディスカバリの項目、`session` のフックを持ちます。

```ts title="apps/hono/src/oidc-provider/features/session-management/feature.ts（計画）"
import { defineFeature } from '../feature.js';
import { overwriteBrowserState, sessionStateResponseOf } from './browser-state.js';
import { checkSessionPage } from './endpoints/check-session/page.js';

/**
 * EXPERIMENTAL — OpenID Connect Session Management 1.0. A successful
 * authorization response carries session_state and sets the OP browser state
 * cookie (browser-state.ts). GET /session/check is the check_session_iframe an
 * RP embeds; GET /session/check/origin tells that iframe whether a message
 * came from an origin of a redirect_uri of the client. When the end session
 * endpoint of rp-initiated-logout ends a session, the browser state is
 * overwritten, so the iframe answers "changed".
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
export const sessionManagement = defineFeature({
  id: 'session-management',
  routes: [
    { path: '/session/check', app: checkSessionPage, methods: ['GET'], subpaths: { '/origin': ['GET'] } },
  ],
  // Session Management 1.0 §3.3 metadata.
  discovery: (issuer) => ({ check_session_iframe: `${issuer}/session/check` }),
  session: {
    identifiesSessions: true,
    authorizationResponse: sessionStateResponseOf,
    ended: overwriteBrowserState,
  },
});
```

ルートの書き方は、いまの `rp-initiated-logout` の `feature.ts` が `/logout` と `/logout/approve` を持つのと同じです。
`identifiesSessions` は、[CLI で選べるログアウトの機能を分ける](../cli-features/) の計画どおり `true` にしています。
「判断してほしいこと」に書いたとおり、この機能のコードは `sid` もクライアントの記録も読まないので、`false` にする形も考えられます。
ディスカバリの値をどう決めたかは、ケース [check_session_iframe の応答](./check-session-iframe/) にあります。

### 認可レスポンスに session_state を付け、ブラウザ状態の Cookie を置く

ブラウザ状態の値、その Cookie、`session.authorizationResponse` として呼ばれる関数を、機能のディレクトリに置きます。

```ts title="apps/hono/src/oidc-provider/features/session-management/browser-state.ts（計画）"
import { computeSessionState, originOf } from '@maronn-openid-connect/experimental/session-management';

/** OP のブラウザ状態を持つ Cookie の名前。check_session_iframe のスクリプトが読む。 */
export const BROWSER_STATE_COOKIE_NAME = 'oidc_browser_state';

/** バイト列を、パディングなしの base64url で表す。 */
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * ブラウザのセッション ID から、OP のブラウザ状態の値を返す。
 *
 * 値は、`browser-state:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表したものである。
 * `sid`（`sid:` を前に付けて計算する）とは違う値になるので、Cookie を読んだスクリプトが、RP に渡った `sid` と突き合わせられない。
 * 同じセッションからは同じ値が出るので、ストアに保存しない。
 *
 * @spec OIDC Session Management 1.0 §3.2
 */
export async function browserStateOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`browser-state:${sessionId}`));
  return toBase64Url(new Uint8Array(digest));
}

/**
 * ブラウザ状態の `Set-Cookie` の値を返す。
 *
 * check_session_iframe のスクリプトが `document.cookie` で読むので、`HttpOnly` を付けない。
 * ほかのサイトのページに埋め込まれた iframe にも渡るように、`SameSite=None` と `Secure` を付ける。
 *
 * @spec OIDC Session Management 1.0 §3.2
 */
export function buildBrowserStateCookie(value: string): string {
  return BROWSER_STATE_COOKIE_NAME + '=' + value + '; Secure; SameSite=None; Path=/';
}

/**
 * 成功の認可レスポンスに足す `session_state` と、ブラウザ状態の Cookie を返す。
 *
 * base の `authorizationResponseExtrasOf()` が、機能の `session.authorizationResponse` として呼ぶ。
 * ソルトは、応答ごとに 16 バイトの乱数から作る。
 * オリジンを持たない redirect_uri（`originOf()` が `null`）では、文字列 `null` をオリジンとして計算する。
 *
 * @spec OIDC Session Management 1.0 §2
 * @spec OIDC Session Management 1.0 §3.2
 */
export async function sessionStateResponseOf(input: {
  clientId: string;
  redirectUri: string;
  sessionId: string;
}): Promise<{ parameters: Record<string, string>; cookies: string[] }> {
  const browserState = await browserStateOf(input.sessionId);
  const sessionState = await computeSessionState({
    clientId: input.clientId,
    origin: originOf(input.redirectUri) ?? 'null',
    browserState,
    salt: toBase64Url(crypto.getRandomValues(new Uint8Array(16))),
  });
  return { parameters: { session_state: sessionState }, cookies: [buildBrowserStateCookie(browserState)] };
}

/**
 * ログアウトのエンドポイントがセッションを終えた後に、ブラウザ状態を新しい乱数の値で上書きする Cookie を返す。
 *
 * 機能の `session.ended` として呼ばれる。
 * Cookie を消さずに上書きするので、Cookie が見えないのは iframe が Cookie を読めないときだけになり、前に返した `session_state` には iframe が `changed` を返す。
 *
 * @spec OIDC Session Management 1.0 §3.2
 */
export async function overwriteBrowserState(): Promise<{ cookies: string[] }> {
  return { cookies: [buildBrowserStateCookie(toBase64Url(crypto.getRandomValues(new Uint8Array(32))))] };
}
```

`browserStateOf()` は、`sid` のページの `sessionIdClaimOf()` と同じ手順で、前置きだけを変えた値を返します。
値を `sid` にしない理由と、`HttpOnly` を付けない理由は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の根拠にあります。
`SameSite=None` にするのは、いまのセッションの Cookie と同じ `SameSite=Lax` では、ブラウザが RP のページに埋め込まれた iframe に Cookie を渡さないからです。
`Max-Age` を付けないのは、いまのセッションの Cookie（`cookies.ts` の `buildSessionCookie()`）と同じく、ブラウザを閉じるまで残すためです。

`sessionStateResponseOf()` が受け取る値は、`session.authorizationResponse` のフックの型と同じです。
`overwriteBrowserState()` は、`session.ended` のフックが渡す依存と入力を読まないので、引数を持ちません。
受け取る引数が少ない関数は、そのままフックの型に入ります。

案 B が選ばれたら、`browserStateOf()` の代わりに `sessionIdClaimOf()` で値を作り、`overwriteBrowserState()` の代わりに `Max-Age=0` の Cookie を返す関数を置きます。
案 C なら、この機能を作りません。

### base が、成功の認可レスポンスにフックの値を足す

base の `features/feature.ts` に、`session.authorizationResponse` を読む関数を足します。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（session.authorizationResponse を読む関数の計画）"
/**
 * 成功の認可レスポンスに足すパラメーターと Cookie を、機能の `session.authorizationResponse` を機能の順に呼んで返す。
 *
 * パラメーターは機能の順に重ね、Cookie は順につなぐ。
 * どの機能もフックを持たなければ、空のパラメーターと空の配列を返す。
 */
export async function authorizationResponseExtrasOf(
  features: readonly Feature[],
  input: { clientId: string; redirectUri: string; sessionId: string },
): Promise<{ parameters: Record<string, string>; cookies: string[] }> {
  const parameters: Record<string, string> = {};
  const cookies: string[] = [];
  for (const feature of features) {
    const extras = await feature.session?.authorizationResponse?.(input);
    Object.assign(parameters, extras?.parameters);
    cookies.push(...(extras?.cookies ?? []));
  }
  return { parameters, cookies };
}
```

この関数を、成功の認可レスポンスを組み立てる場所が、セッション ID が分かるときに呼びます。
認可コードを返す `buildSuccessResponse()` は、足すパラメーターを受け取れるようにします。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/outcome.ts（buildSuccessResponse の計画）"
 export async function buildSuccessResponse(
   responseMode: AuthorizationResponseMode | undefined,
   redirectUri: string,
   code: string,
   state: string | undefined,
   issuer: string,
+  extraParameters: Readonly<Record<string, string>> = {},
 ): Promise<AuthorizationResponse> {
-  const parameters = { code, state };
+  const parameters = { ...extraParameters, code, state };
   if (responseMode) {
     return responseMode.respond(redirectUri, parameters);
   }
   return plainQueryResponse(redirectUri, parameters, issuer);
 }
```

足すパラメーターを先に置くので、機能が `code` や `state` と同じ名前を返しても、応答の `code` と `state` は変わりません。
パラメーターはレスポンスモードの `respond()` にそのまま渡るので、クエリ、フラグメント、`form_post`、JARM のどれでも `session_state` が運ばれます。

フックを読む場所は、次のとおりです。
Cookie は、どこでも、その結果の HTTP レスポンスに付けます。

- `endpoints/authorize/steps/issue-authorization-code.ts`：`prompt=none` など、画面を出さずに認可コードを返すときです。`buildSuccessResponse()` に、読んだパラメーターを渡します。
- `endpoints/consent/pipeline.ts`：同意の後に認可コードを返すときです。`buildConsentRedirect()` は、拒否の応答（`deny-authorization.ts`）にも使われるので、関数の中ではなく、成功の応答を返すこの呼び出し元で読みます。
- `features/implicit-flow/response-type.ts` と `features/implicit-flow/steps/issue-implicit-response.ts`：インプリシットフローの、画面を出さずに返す応答と、同意の後の応答です。
- `features/hybrid-flow/response-type.ts` と `features/hybrid-flow/steps/issue-hybrid-response.ts`：ハイブリッドフローの、同じ 2 つの応答です。

エラーの応答を組み立てる場所（`buildErrorResponse()` を呼ぶ 4 つのステップと、同意の拒否）からは読みません。
成功の応答とエラーの応答で扱いを分ける理由は、§2 の強さの違いです。

> When the OP supports session management, it MUST
> also return the Session State as an additional "session_state"
> parameter in the Authentication Response and SHOULD also return the
> Session State as an additional "session_state" parameter in the
> Authentication Error Response.
>
> — OIDC Session Management 1.0 §2

エラーの応答に付けない案を推す理由は、ケース [エラーの応答の session_state](./session-state-in-error/) にあります。

採らなかった形は、次の 2 つです。

- 機能が、パイプラインの owner block で応答に `session_state` を足す形です。成功の応答を組み立てる場所は、認可エンドポイント、同意、インプリシットフロー、ハイブリッドフローのステップの中にあり、パイプラインのファイルには出ていません。[CLI で選べるログアウトの機能を分ける](../cli-features/) が、同じ理由でフックを選んでいます。
- レスポンスモードの側で `session_state` を足す形です。レスポンスモードは成功の応答とエラーの応答の両方を運び、どのクライアントのどのセッションの応答かを受け取りません。

### ログアウトでブラウザ状態を書き換える

ログアウトのエンドポイントは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の計画で、セッションを削除した後に `endBrowserSession()` から `sessionEndedOf()` を呼び、機能が返した Cookie を応答に足します。
この機能の `session.ended` は、上の `overwriteBrowserState()` です。
返した Cookie は、`post_logout_redirect_uri` への 302、完了画面、フロントチャネルの iframe を並べた画面のどれにも付きます。

`endBrowserSession()` は、ストアにセッションが見つからないときは機能を呼びません。
そのため、ストアでセッションの期限が切れた後のログアウトでは、ブラウザ状態は書き換わりません。
この限りは、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の「比べた案」の後に書きました。

### check_session_iframe のページと、オリジンを確かめるルート

機能のルートは、iframe のページと、送り主のオリジンを確かめるルートの 2 つです。

```ts title="apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.ts（計画）"
import { Hono } from 'hono';
import { dependenciesOf } from '../../../../endpoints/handler.js';
import { CHECK_SESSION_IFRAME_HTML } from '../../check-session-iframe.js';
import { isExpectedOrigin } from '../../origin.js';

export const checkSessionPage = new Hono<{ Variables: Record<string, any> }>();

/** check_session_iframe - GET: RP のページに見えない iframe で埋め込まれるページ。 */
checkSessionPage.get('/', () =>
  new Response(CHECK_SESSION_IFRAME_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
);

/** iframe のスクリプトが、メッセージの送り主のオリジンを確かめるために呼ぶ。 */
checkSessionPage.get('/origin', async (c) => {
  const url = new URL(c.req.raw.url);
  const expected = await isExpectedOrigin(
    dependenciesOf(c),
    url.searchParams.get('client_id'),
    url.searchParams.get('origin'),
  );
  return new Response(null, { status: expected ? 204 : 403, headers: { 'Cache-Control': 'no-store' } });
});
```

```ts title="apps/hono/src/oidc-provider/features/session-management/origin.ts（計画）"
import { originOf } from '@maronn-openid-connect/experimental/session-management';
import type { ProviderDependencies } from '../../dependencies.js';

/**
 * check_session_iframe に届いたメッセージの送り主のオリジンが、クライアントの redirect_uri のどれかのオリジンと一致すれば true を返す。
 *
 * `session_state` は redirect_uri のオリジンで計算するので、ほかのオリジンからのメッセージは計算せずに断る。
 * `client_id` か `origin` が無いとき、登録されていないクライアントのときは false を返す。
 *
 * @spec OIDC Session Management 1.0 §3.2
 */
export async function isExpectedOrigin(
  deps: Pick<ProviderDependencies, 'clientResolver'>,
  clientId: string | null,
  origin: string | null,
): Promise<boolean> {
  if (!clientId || !origin) return false;
  const client = await deps.clientResolver.findClient(clientId);
  if (client === null) return false;
  return client.redirectUris.some((redirectUri) => originOf(redirectUri) === origin);
}
```

iframe のページは、`message` の受け口を持つスクリプトだけの HTML です。
OP は、いま `X-Frame-Options` も CSP の `frame-ancestors` も付けていないので、このページは RP のページに埋め込めます（`apps/hono/src` と `apps/nextjs/src` を検索して確かめました）。
画面を返す `renderView()` は、渡されたヘッダーを応答に付けられますが（`views.test.tsx` が `X-Frame-Options: DENY` を渡す例を確かめています）、このページは `renderView()` を通さずに返すので、その影響を受けません。
受け口は、次の形にする計画です。

```js title="apps/hono/src/oidc-provider/features/session-management/check-session-iframe.ts（iframe のスクリプトの計画の抜粋）"
window.addEventListener('message', function (e) {
  var data = typeof e.data === 'string' ? e.data : '';
  var space = data.lastIndexOf(' ');
  var clientId = data.substring(0, space);
  var sessionState = data.substring(space + 1);
  var salt = sessionState.split('.')[1];
  if (space <= 0 || !salt) {
    reply(e, 'error');
    return;
  }
  checkOrigin(clientId, e.origin, function (expected) {
    if (!expected) {
      reply(e, 'error');
      return;
    }
    var browserState = readCookie('oidc_browser_state');
    if (browserState === null) {
      // OP のブラウザ状態の置き場所のケースの案 A：読めなければ、RP に入り直させない。
      reply(e, 'error');
      return;
    }
    var computed = sha256Hex(clientId + ' ' + e.origin + ' ' + browserState + ' ' + salt) + '.' + salt;
    reply(e, computed === sessionState ? 'unchanged' : 'changed');
  });
}, false);

function reply(e, stat) {
  e.source.postMessage(stat, e.origin);
}
```

抜粋に出てくる 3 つの関数は、同じスクリプトに置きます。

- `checkOrigin()` は、`XMLHttpRequest` で `/session/check/origin` を呼び、204 なら `true` を渡します。同じクライアントとオリジンの答えは覚えておき、2 回目からはサーバーに尋ねません。
- `readCookie()` は、`document.cookie` から名前の一致する値を返し、無ければ `null` を返します。
- `sha256Hex()` は、スクリプトに埋め込む SHA-256 の実装で、文字列を UTF-8 にしてから計算し、16 進数で返します。サーバーの `computeSessionState()` も `TextEncoder` で UTF-8 にしてから計算するので、同じ値が出ます。

受け口が何を返すかの根拠は、ケース [check_session_iframe の応答](./check-session-iframe/) にあります。
Cookie を読めないときに `error` を返す 1 か所だけが、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の答えで変わり、案 B なら空の値で計算し直します。

この形にした理由は、次のとおりです。

- iframe は、ページを読み込むときには、どのクライアントのメッセージが届くかを知りません。RP は `check_session_iframe` の URL をそのまま読み込み、OIDF Conformance Suite もそうします。そのため、オリジンは、メッセージが届いてからサーバーに尋ねます。
- オリジンを尋ねるルートは、`Cache-Control: no-store` で答え、ブラウザに答えを残させません。クライアントの redirect_uri が変わったときに、古い答えを使わないためです。
- スクリプトは、ES5 の構文だけで書きます。OIDF Conformance Suite のブラウザ HtmlUnit は独自の JavaScript エンジンで動き、新しい構文をどこまで実行できるかを確かめていないからです。
- SHA-256 は、`crypto.subtle.digest()` を使わずにスクリプトに埋め込みます。この対応の調べで HtmlUnit のソースを読んだところ、`crypto.subtle.digest()` の SHA-256 に対応していましたが、実際に動かしてはいません。埋め込めばブラウザの対応に頼らずに済みますが、スクリプトは長くなります。

このルートには、誰でも、あるオリジンがあるクライアントの redirect_uri のオリジンかを尋ねられます。
redirect_uri は認可リクエストの URL にも現れる値なので、このルートで新しく明かす情報は小さいと考えました。

採らなかった形は、次の 3 つです。

- iframe のページに、すべてのクライアントの redirect_uri のオリジンを埋め込む形です。クライアントの一覧がどのページからも読めるようになり、動的クライアント登録で増えたクライアントのために、ページを返すたびにすべてのクライアントを読むことになります。
- iframe の URL にクライアント ID を付けてもらい、そのクライアントのオリジンだけを埋め込む形です。RP は `check_session_iframe` の URL をそのまま読み込むので、クライアント ID は付きません。
- オリジンを確かめず、計算し直した値が合わなければ `changed` を返す形です。ほかのオリジンから届いた値は計算し直しても合いませんが、仕様は、ほかのオリジンからのメッセージを拒むことを求めています（ケース [check_session_iframe の応答](./check-session-iframe/)）。

Next.js の雛形では、2 つのルートを `apps/nextjs/src/app/(session-management)/session/check/route.ts` と `apps/nextjs/src/app/(session-management)/session/check/origin/route.ts` に置きます。
iframe の HTML とオリジンを確かめる関数は、`_oidc-provider/features/session-management/` に、Hono と同じ内容で置きます。

### 新しいエンドポイントに合わせて、地図とテストの準備を足す

この対応の調べで、新しいエンドポイントには、次のものが要ると分かりました。

- `packages/test-catalog/src/scenarios` の `RequestScenario`。地図の検査（check-map）が、エンドポイントごとのシナリオを求めます。
- `packages/live-op/src/scenarios` のレシピと、`OP_ROUTES` へのパスの追加。
- `FeatureRoute.subpaths`。上の `feature.ts` に、`/origin` を書いています。
- `apps/map/changes/logout-profiles.md` の、足した関数ごとの節。

## 検討事項

この方針の中で、OP の振る舞いを決める必要があったところを、読む順に並べます。

- [成功の応答に session_state を付ける](./session-state-in-response/)：「認可レスポンスに session_state を付け、ブラウザ状態の Cookie を置く」の `sessionStateResponseOf()` と、それを読む場所から出てきた検討です。成功の認可レスポンスのすべてに付けることを、仕様どおりと見立てました。オリジンを持たない redirect_uri の扱いも、ここに書きました。
- [エラーの応答の session_state](./session-state-in-error/)：base がフックを成功の応答の場所からだけ読むところから出てきた検討です。エラーの応答に付けるのは、仕様が SHOULD で求めることなので、選ぶ必要があります。推す案 A は、成功の応答にだけ付けます。問い 9 の後半として尋ね、答えはまだです。
- [OP のブラウザ状態の置き場所](./browser-state-cookie/)：`browserStateOf()`、`buildBrowserStateCookie()`、`overwriteBrowserState()` と、iframe の `readCookie()` から出てきた検討です。サードパーティの Cookie を拒むブラウザでは、どの置き場所でも iframe が状態を読めないことがあるので、そのときの返事とログアウトでの変え方を含めて選ぶ必要があります。問い 9 として尋ね、気になる点が返されて案を出し直しました。答えはまだです。
- [check_session_iframe の応答](./check-session-iframe/)：iframe のスクリプトの `message` の受け口、`isExpectedOrigin()`、ディスカバリの `check_session_iframe` から出てきた検討です。オリジンを確かめること、`changed` と `unchanged` を返すこと、`https` の URL を載せることを、仕様どおりと見立てました。Cookie を読めないときの返事は、前のケースの答えに従います。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
