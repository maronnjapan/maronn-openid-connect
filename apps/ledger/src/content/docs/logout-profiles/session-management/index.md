---
title: "check_session_iframe と session_state を出す"
description: 拡張機能 session-management が、成功の認可レスポンスに session_state とブラウザ状態の Cookie を付け、check_session_iframe のページと送り主のオリジンを確かめるルートを持ち、ログアウトでブラウザ状態の Cookie を上書きし、ディスカバリに check_session_iframe を載せるようにした実装。
status: implemented
focus: [ response, check, discovery, endSession ]
prs: [320]
---

## このページを読む目的

Session Management 1.0 を、どのファイルにどう足したかを、コードで確かめるためのページです。
Session Management では、OP は RP にログアウトを知らせません。
代わりに、成功の認可レスポンスに `session_state` を付け、RP のページに埋め込まれた OP の iframe（check_session_iframe）が、セッションが変わったかを RP に答えます。
ブラウザ状態の置き場所と、エラーの応答の扱いは、2026-12-15 に人が問い 9 で選んだ案 A のとおりに実装しました。
計画から変えたところは「判断してほしいこと」に挙げ、変えた理由は「実装」の各手順に書きました。
読んだ後は、「検討事項」の 4 つのケースを順に読んでください。

## 判断してほしいこと

- `session_state` とブラウザ状態の Cookie を、`Feature` の `session.authorizationResponse` のフックで返し、成功の認可レスポンスを組み立てる 4 つのステップが、base の `sessionResponseExtrasOf()` を通してそれを足す形でよいか。
- check_session_iframe を、ページを返すステップと、メッセージの送り主のオリジンを確かめるステップを持つエンドポイント `check-session` にした形でよいか。iframe は、クライアントとオリジンの組ごとに 1 度だけ、`/session/check/origin` でサーバーに尋ねます。
- iframe のスクリプトを ES5 の構文だけで書き、SHA-256 をスクリプトに埋め込んだ形でよいか。
- 計画と違う、次の点でよいか。
  - `session.identifiesSessions` を付けませんでした。計画では `true` にするとしていました。問い 9 で人が選んだ案 A では、ブラウザ状態に `sid` を使わないので、この機能のコードは `sid` もクライアントの記録も読みません。そのため、`session-management` だけを有効にした OP の ID Token には `sid` が入らず、クライアントも記録されません。
  - フックを、成功の認可レスポンスを組み立てる場所から直接ではなく、base の `session-response.ts` の `sessionResponseExtrasOf()` を通して呼ぶようにしました。インプリシットフローとハイブリッドフローのレスポンスタイプのハンドラは、フックを読まず、認可エンドポイントのステップが求めた値を受け取ります。
  - 同意の後の応答では、同意のパイプラインではなく、ステップのファイルに足した関数 `buildApprovedConsentRedirect()` がフックを読みます。
  - オリジンを確かめる関数を、機能の直下の `origin.ts` ではなく、エンドポイントのステップ `checkMessageOrigin()` にし、リクエストから値を取り出す関数 `originCheckInputOf()` を機能の `request.ts` に置きました。
  - iframe のページの応答にも、`Cache-Control: no-store` を付けました。計画では、オリジンを確かめるルートの応答にだけ付けるとしていました。

OP の振る舞いは、4 つのケースで決めました。

- 成功の応答に付けることは、[成功の応答に session_state を付ける](./session-state-in-response/) で、仕様どおりと見立てて実装しました。その読み方でよいかを確かめてください。`openid` を含まない OAuth 2.0 の認可リクエストへの応答にも付けている点を、そのケースで尋ねています。
- エラーの応答に付けないことは、[エラーの応答の session_state](./session-state-in-error/) で、2026-12-15 に問い 9 の後半として尋ね、人が選んだ案 A のとおりに実装しました。
- ブラウザ状態の置き場所は、[OP のブラウザ状態の置き場所](./browser-state-cookie/) で、2026-12-15 に問い 9 として尋ね、案を出し直した後に人が選んだ案 A のとおりに実装しました。
- iframe の返事とディスカバリの値は、[check_session_iframe の応答](./check-session-iframe/) で、仕様どおりと見立てて実装しました。期待するオリジンを redirect_uri のオリジンにした点も、そのケースで確かめてください。

## いま見ているところ

図の 4 つの箱を扱います。

- 「認可レスポンスを返す」：成功の認可レスポンスに `session_state` を付け、同じ応答にブラウザ状態の Cookie を付けます。
- 「RP が check_session_iframe でセッションが変わったかを確かめる」：この対応で足したエンドポイントです。RP のページに埋め込まれた OP の iframe が、ブラウザ状態の Cookie から `session_state` を計算し直し、`changed` か `unchanged` を返します。
- 「セッションを終える」：ログアウトのエンドポイントがセッションを終えると、機能の `session.ended` が呼ばれます。この機能は、そこでブラウザ状態を上書きする Cookie を返します。
- 「ディスカバリで、ログアウトの方式を知らせる」：iframe の URL を `check_session_iframe` として載せます。

手前の「セッションにログインしたクライアントを記録する」は、この機能では使いません。
クライアントを記録するのは、`backchannel-logout` か `frontchannel-logout` を有効にした OP だけです。

前後のページとは、次のようにつながります。

- `Feature` の `session` のフックの型と、`authorizationResponse` を機能の順に呼ぶ `authorizationResponseExtrasOf()` は、機能の分け方のページが決めました。このページは、`authorizationResponse` の中身と、それを呼ぶ場所を示します：[CLI で選べるログアウトの機能を分ける](../cli-features/)
- `session.ended` を呼ぶ `endBrowserSession()` と、返った Cookie をログアウトの応答に付ける部分は、クライアントの記録のページが決めました：[セッションにログインしたクライアントを記録する](../logged-in-clients/)
- `sid` のページの `sessionIdClaimOf()` は、ブラウザのセッション ID の SHA-256 から `sid` を作ります。このページの `browserStateOf()` は、同じ手順で、前に付ける文字列だけを変えた別の値を作ります：[ID Token に sid を入れる](../session-id/)
- 前のページは、RP のログアウトの URI を iframe で開く画面を足しました。その画面の応答にも、この機能の `session.ended` が返す Cookie が付きます：[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)
- 次のページは、Session OP の認定計画を走らせます：[ログアウトの認定計画を手元と CI で走らせる](../conformance/)

## 実装

以下の `apps/hono/src/oidc-provider/` のファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/` の下の同じ場所にも、同じ内容で置きました。
違うのは、check_session_iframe のルートの置き場所だけです（下の「check_session_iframe を、2 つのステップを持つエンドポイントにした」）。

### session_state を計算する純関数を session-state.ts に置いた

`session_state` の式は、この対応の最初のコミットで `packages/experimental` に置き、テストも書きました。
その後、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) で人が選んだ案 A に合わせて、コードとテストを変えずに、機能のディレクトリの `session-state.ts` へ移しました。
機能のコードは、同じディレクトリの `session-state.ts` から読みます。

```ts title="apps/hono/src/oidc-provider/features/session-management/session-state.ts（computeSessionState と originOf）"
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

純関数にしたのは、フレームワークに依らない式を一か所に置いてテストするためです。
iframe のスクリプトは、この関数を import できないので、同じ式を ES5 で書き直しました（下の「iframe のスクリプトを ES5 で書き、SHA-256 を埋め込んだ」）。
両方が同じ値を出すことは、`check-session-iframe.test.ts` で、スクリプトの `sha256Hex()` の値と `computeSessionState()` の値を比べて確かめています。

### 機能の定義に、ルート、ディスカバリ、session のフックを書いた

`session-management` の機能の `feature.ts` は、ルート、ディスカバリの項目、`session` のフックを持ちます。

```ts title="apps/hono/src/oidc-provider/features/session-management/feature.ts"
import { defineFeature } from '../feature.js';
import { overwriteBrowserState, sessionStateResponseOf } from './browser-state.js';
import { checkSessionPage } from './endpoints/check-session/page.js';

/**
 * OpenID Connect Session Management 1.0: a successful authorization response of
 * a browser session carries session_state and sets the browser state cookie
 * (browser-state.ts). GET /session/check is the check_session_iframe an RP
 * embeds, and GET /session/check/origin tells its script whether a message came
 * from the origin of a redirect_uri of the client. When the end session
 * endpoint of rp-initiated-logout ends a session, the browser state cookie is
 * overwritten, so the iframe answers "changed". The feature puts no sid into
 * the ID Tokens and records no client: it reads neither.
 */
export const sessionManagement = defineFeature({
  id: 'session-management',
  routes: [
    { path: '/session/check', app: checkSessionPage, methods: ['GET'], subpaths: { '/origin': ['GET'] } },
  ],
  // Session Management 1.0 §3.3 metadata.
  discovery: (issuer) => ({ check_session_iframe: `${issuer}/session/check` }),
  session: {
    // Session Management 1.0 §2: session_state in every successful authentication response, with the browser state cookie.
    authorizationResponse: sessionStateResponseOf,
    // Session Management 1.0 §3.2: a logout changes the browser state, so the iframe answers "changed".
    ended: overwriteBrowserState,
  },
});
```

ルートの書き方は、`rp-initiated-logout` の `feature.ts` が `/logout` と `/logout/approve` を持つのと同じです。
`subpaths` には、`/session/check` の下の `/origin` が受け付けるメソッドを書きます。
ディスカバリの値をどう決めたかは、ケース [check_session_iframe の応答](./check-session-iframe/) にあります。

`session.identifiesSessions` は付けませんでした。
計画では、ほかの 2 つの機能と同じく `true` にするとしていましたが、問い 9 で人が選んだ案 A では、ブラウザ状態の値に `sid` を使いません。
この機能のコードは、`sid` もクライアントの記録も読まないので、`true` にすると、使わない値を ID Token とストアに足すことになります。
`feature.test.ts` は、`identifiesSessionsOf([sessionManagement])` が `false` になることを確かめています。

Next.js の `feature.ts` は、`routes` を持ちません。
Next.js のルートは、ファイルの置き場所で決まるからです。

### ブラウザ状態の値と Cookie、session_state を返す関数を browser-state.ts に置いた

ブラウザ状態の値、その Cookie、`session.authorizationResponse` と `session.ended` として呼ばれる関数を、機能のディレクトリの `browser-state.ts` に置きました。

```ts title="apps/hono/src/oidc-provider/features/session-management/browser-state.ts（ファイルの先頭の説明を除く）"
import { generateRandomString } from '@maronn-openid-connect/core';
import { computeSessionState, originOf } from './session-state.js';
import type { AuthorizationResponseExtras, SessionAuthorizationResponseInput, SessionEndedResult } from '../feature.js';

/** The name of the cookie of the browser state; the script of the check_session_iframe reads it. */
export const BROWSER_STATE_COOKIE_NAME = 'oidc_browser_state';

/**
 * ブラウザのセッション ID から、OP のブラウザ状態の値を計算して返す。
 *
 * 値は、`browser-state:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字である。
 * セッション ID は `session_id` の Cookie の値そのもので、持っていればそのエンドユーザーとして SSO を受けられるので、スクリプトから読める Cookie にはそのまま入れない。
 * `sid`（`sid:` を前に付けて計算する）とも違う値になるので、Cookie を読んだスクリプトが、クライアントに渡った `sid` と突き合わせられない。
 * 同じセッション ID からは同じ値が返るので、ストアに保存しない。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function browserStateOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`browser-state:${sessionId}`));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * ブラウザ状態の Cookie の `Set-Cookie` の値を返す。
 *
 * check_session_iframe のスクリプトが `document.cookie` で読むので、`HttpOnly` を付けない。
 * ほかのサイトのページに埋め込まれた iframe にも渡るように、`SameSite=None` と `Secure` を付ける。
 * `Max-Age` は付けず、セッションの Cookie（`cookies.ts` の `buildSessionCookie()`）と同じく、ブラウザを閉じるまで残す。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export function buildBrowserStateCookie(value: string): string {
  return `${BROWSER_STATE_COOKIE_NAME}=${value}; Secure; SameSite=None; Path=/`;
}

/**
 * 成功の認可レスポンスに足す `session_state` と、ブラウザ状態の Cookie を返す。
 *
 * 機能の `session.authorizationResponse` として、base の `authorizationResponseExtrasOf()` から呼ばれる。
 * `session_state` は、`client_id`、redirect_uri のオリジン（`originOf()`）、ブラウザ状態（`browserStateOf()`）、ソルトから `computeSessionState()` で計算する。
 * ソルトは、応答ごとに 16 バイトの乱数を base64url で表した値である。
 * オリジンを持たない redirect_uri（`originOf()` が `null` を返す、`http` と `https` 以外のスキーム）では、文字列 `null` をオリジンとして計算する。
 * 同じ応答に、ブラウザ状態の Cookie（`buildBrowserStateCookie()`）を付ける。
 *
 * @spec OpenID Connect Session Management 1.0 §2
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function sessionStateResponseOf(input: SessionAuthorizationResponseInput): Promise<AuthorizationResponseExtras> {
  const browserState = await browserStateOf(input.sessionId);
  const sessionState = await computeSessionState({
    clientId: input.clientId,
    origin: originOf(input.redirectUri) ?? 'null',
    browserState,
    salt: generateRandomString(16),
  });
  return { parameters: { session_state: sessionState }, cookies: [buildBrowserStateCookie(browserState)] };
}

/**
 * ログアウトのエンドポイントがセッションを終えた後に、ブラウザ状態を新しい乱数の値で上書きする Cookie を返す。
 *
 * 機能の `session.ended` として呼ばれる。
 * Cookie を消さずに上書きするので、終えたセッションの `session_state` に、check_session_iframe は `changed` を返す。
 * iframe に Cookie が見えないのは、iframe が Cookie を読めないとき（サードパーティの Cookie を拒むブラウザなど）だけになり、そのとき iframe は `error` を返す。
 * 値は 32 バイトの乱数を base64url で表した値で、`browserStateOf()` の値と同じ長さである。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 * @spec OpenID Connect Session Management 1.0 §5.1
 */
export async function overwriteBrowserState(): Promise<SessionEndedResult> {
  return { cookies: [buildBrowserStateCookie(generateRandomString(32))] };
}
```

`browserStateOf()` は、`sid` のページの `sessionIdClaimOf()` と同じ手順で、前に付ける文字列だけを `browser-state:` に変えた値を返します。
値を `sid` にしない理由と、`HttpOnly` を付けない理由は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の根拠にあります。
`SameSite=None` にしたのは、いまのセッションの Cookie と同じ `SameSite=Lax` では、ブラウザが RP のページに埋め込まれた iframe に Cookie を渡さないからです。

計画では、乱数とハッシュを base64url にする関数 `toBase64Url()` をこのファイルに置くとしていました。
実装では、ソルトと上書きの値を core の `generateRandomString()`（指定したバイト数の乱数を base64url で返す関数）で作り、ハッシュの base64url は `sessionIdClaimOf()` と同じ書き方で `browserStateOf()` の中に書きました。
base64url にする場所が `browserStateOf()` の 1 か所だけになったので、関数を分けませんでした。

`sessionStateResponseOf()` の引数と戻り値の型は、`session.authorizationResponse` のフックの型（`SessionAuthorizationResponseInput` と `AuthorizationResponseExtras`）です。
`overwriteBrowserState()` は、`session.ended` のフックが渡す依存と入力を読まないので、引数を持ちません。
受け取る引数が少ない関数は、そのままフックの型に入ります。

### base が、成功の認可レスポンスにフックの値を足す

フックを読むのは、base の `session-response.ts` に置いた `sessionResponseExtrasOf()` です。

```ts title="apps/hono/src/oidc-provider/session-response.ts（ファイルの先頭の説明を除く）"
import { features } from './features/enabled.js';
import { authorizationResponseExtrasOf, type AuthorizationResponseExtras } from './features/feature.js';

/**
 * 成功の認可レスポンスに機能が足すパラメーターと Cookie を返す。
 *
 * 有効な機能の `session.authorizationResponse` を、機能の順に呼ぶ（`authorizationResponseExtrasOf()`）。
 * セッション ID がないとき（`sessionId` を返さない `sessionResolver` に差し替えたときなど）は、機能を呼ばず、空のパラメーターと空の配列を返す。
 *
 * @spec OpenID Connect Session Management 1.0 §2
 */
export async function sessionResponseExtrasOf(
  sessionId: string | undefined,
  response: { clientId: string; redirectUri: string },
): Promise<AuthorizationResponseExtras> {
  if (!sessionId) return { parameters: {}, cookies: [] };
  return authorizationResponseExtrasOf(features, { ...response, sessionId });
}
```

`authorizationResponseExtrasOf()` は、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `features/feature.ts` に足した関数で、機能の `authorizationResponse` を機能の順に呼び、パラメーターを重ね、Cookie をつないで返します。
計画では、成功の認可レスポンスを組み立てる場所が、この関数を直接呼ぶとしていました。
実装では、`features/enabled.ts` の機能の一覧を読むところを `sessionResponseExtrasOf()` の 1 か所にまとめました。
セッション ID を持たないセッションを返す `sessionResolver` に差し替えた OP では、機能を呼ばず、`session_state` も Cookie も付けません。

`sessionResponseExtrasOf()` を呼ぶのは、成功の認可レスポンスを組み立てる 4 つのステップです。

- 認可エンドポイントの `issue-authorization-code.ts`：画面を出さずに認可コードを返すとき（`prompt=none` や SSO）と、インプリシットフローかハイブリッドフローのハンドラに任せるときです。
- 同意のエンドポイントの `build-authorization-response.ts`：同意の後に認可コードを返すときです。
- インプリシットフローの `issue-implicit-response.ts` と、ハイブリッドフローの `issue-hybrid-response.ts`：同意の後に、それぞれのフローの応答を返すときです。

認可エンドポイントのステップは、次のように、認可コードの応答では `buildSuccessResponse()` にパラメーターを渡し、結果に Cookie を付けます。
ハンドラに任せるときは、求めた値をハンドラの入力の `extras` に入れて渡します。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts（抜粋）"
@@ issueAuthorizationCodeResponse @@
   // 機能が応答するレスポンスタイプ（インプリシットフローの `id_token` や `id_token token` など、OIDC Core 1.0 §3.2）なら、その機能のハンドラの結果を返す。
   // ハンドラは、その機能の `feature.ts` の `authorize.responseTypes` に登録したものである。
+  // 有効な機能の一覧はハンドラでは読まないので、ID トークンの `sid` はここで決めて渡す。
+  // 機能が成功の認可レスポンスに足すもの（Session Management 1.0 §2 の `session_state` など）も、同じ理由でここで決めて渡す。
+  // ハンドラは発行できないときに投げるので、結果が返ればクライアントにグラントを渡している。そこでセッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
   const responseType = responseTypeHandlerOf(transaction.responseType);
-  if (responseType) return responseType.respond(deps, input);
+  if (responseType) {
+    const outcome = await responseType.respond(deps, {
+      ...input,
+      sid: await idTokenSidOf(session.sessionId),
+      extras: await sessionResponseExtrasOf(session.sessionId, {
+        clientId: transaction.clientId,
+        redirectUri: transaction.redirectUri,
+      }),
+    });
+    await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
+    return outcome;
+  }
@@ issueAuthorizationCodeResponse @@
+  // 機能が成功の認可レスポンスに足すパラメーターと Cookie を読む（Session Management 1.0 §2 の `session_state` など）。
+  // パラメーターはレスポンスモードが応答を組み立てる前に入れるので、JARM でも署名した JWT に入る。
+  const extras = await sessionResponseExtrasOf(session.sessionId, {
+    clientId: transaction.clientId,
+    redirectUri: transaction.redirectUri,
+  });
   return {
     kind: 'authorization_response',
     response: await buildSuccessResponse(
@@ issueAuthorizationCodeResponse @@
       authCodeData.code,
       transaction.state,
       issuer,
+      extras.parameters,
     ),
+    cookies: extras.cookies,
   };
 }
```

`sid` とクライアントの記録の行は、[ID Token に sid を入れる](../session-id/) と [セッションにログインしたクライアントを記録する](../logged-in-clients/) が足した行です。

ハンドラがフックを自分で読まないのは、モジュールの循環を避けるためです。
ハンドラは、その機能の `feature.ts` が import します。
ハンドラが `features/enabled.ts` まで import すると、`feature.ts` がハンドラを読む時点で、ハンドラがまだ定義されていない状態になります。
そのため、ハンドラは、受け取った `extras` を応答に足すだけにしました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/implicit-flow/response-type.ts（抜粋）"
@@ implicitResponseTypeHandler @@
-  async respond(deps, { transactionId, transaction, session, issuer, responseMode }) {
+  async respond(deps, { transactionId, transaction, session, issuer, responseMode, sid, extras }) {
@@ implicitResponseTypeHandler @@
     const mode = implicitResponseModeOf(responseMode, issuer);
-    return { kind: 'authorization_response', response: await mode.respond(transaction.redirectUri, parameters) };
+    // What the features add to a successful response (session_state, OpenID
+    // Connect Session Management 1.0 §2) goes in before the response mode
+    // encodes it, the parameters of the tokens after it, so a feature cannot
+    // replace them. The cookies travel with the outcome.
+    const response = await mode.respond(transaction.redirectUri, { ...extras.parameters, ...parameters });
+    return { kind: 'authorization_response', response, cookies: extras.cookies };
   },
 };
```

ハイブリッドフローのハンドラ（`features/hybrid-flow/response-type.ts`）も、同じ形で `extras` を足します。

認可コードの応答を組み立てる `buildSuccessResponse()` は、足すパラメーターを受け取れるようにしました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/outcome.ts（抜粋）"
@@ AuthorizationOutcome @@
-  | { kind: 'authorization_response'; response: AuthorizationResponse }
+  | { kind: 'authorization_response'; response: AuthorizationResponse; cookies?: string[] }
@@ buildSuccessResponse @@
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

どの場所でも、機能のパラメーターを先に置き、認可コード、`state`、トークンを後に置きました。
機能が同じ名前のパラメーターを返しても、応答の認可コード、`state`、トークンは変わりません。
パラメーターはレスポンスモードの `respond()` に渡る前に足すので、クエリ、フラグメント、`form_post`、JARM のどれでも `session_state` が運ばれます。
JARM では、署名した JWT の中に入ります。
結果の `cookies` は、Hono の `authorize/page.ts` と Next.js の `authorize/route.ts` が、`respondToClient()` で認可レスポンスの HTTP の応答に付けます。

同意の後の認可コードの応答では、ステップのファイルに足した `buildApprovedConsentRedirect()` がフックを読みます。

```ts title="apps/hono/src/oidc-provider/endpoints/consent/steps/build-authorization-response.ts（buildApprovedConsentRedirect）"
/**
 * 同意の後の成功の認可レスポンスを、機能が足すパラメーターと Cookie を加えて作る。
 *
 * 有効な機能の `session.authorizationResponse` を、ブラウザのセッション ID、クライアント、redirect_uri で呼び（`sessionResponseExtrasOf()`）、返ったパラメーターを `parameters` の前に置いて `buildConsentRedirect()` に渡す。
 * 同じ名前のパラメーターがあれば、`parameters`（認可コードと `state`）の値が勝つ。
 * 返ったパラメーターは、レスポンスモードで符号化する前に加えるので、JARM では JWT の中に入る。
 * 返った Cookie は、トランザクションの Cookie を消す `Set-Cookie` の後に付ける。
 * セッション ID がないセッションでは、機能を呼ばず、`buildConsentRedirect()` と同じ応答を返す。
 *
 * @throws {Error} `buildConsentRedirect()` が投げるとき、または機能のフックが投げたとき。
 * @spec RFC 9207 §2
 * @spec OpenID Connect Session Management 1.0 §2
 */
export async function buildApprovedConsentRedirect(
  deps: ProviderDependencies,
  transaction: AuthTransaction,
  session: AuthSessionInfo,
  redirectUri: string,
  parameters: Record<string, string | undefined>,
  issuer: string,
): Promise<ConsentOutcome> {
  const extras = await sessionResponseExtrasOf(session.sessionId, { clientId: transaction.clientId, redirectUri });
  return buildConsentRedirect(deps, transaction, redirectUri, { ...extras.parameters, ...parameters }, issuer, extras.cookies);
}
```

同意の拒否（`deny-authorization.ts`）の `access_denied` は、これまでどおり `buildConsentRedirect()` で組み立て、フックを読みません。
`buildConsentRedirect()` には、付ける Cookie を受け取る引数 `cookies` を足し、トランザクションの Cookie を消す `Set-Cookie` の後に付けるようにしました。
ステップの定義（`meta`）の `function` は `buildApprovedConsentRedirect` に、`consumes` には `session` を足しました。

計画では、同意のパイプライン（`endpoints/consent/pipeline.ts`）でフックを読むとしていました。
import の境界の lint（`lint-import-boundaries`）が、Hono のパイプラインから `session-response.ts` を import することを許さないので、ステップのファイルに関数を足しました。
パイプラインは、`buildConsentRedirect()` の代わりに `buildApprovedConsentRedirect()` を呼びます。

インプリシットフローとハイブリッドフローの同意のステップは、トークンを発行して同意を記録した後に、`sessionResponseExtrasOf()` を呼びます。

```ts title="apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts（issueImplicitConsentResponse の最後）"
  // 同意とグラントを記録し、ログインのステップから引き継いだ情報を削除する。
  // 認可コードを発行したあとに `record-consent` ステップが行うのと同じ処理である。
  await recordConsentDecision(deps, transactionId, transaction, session, issued, grantedScope);
  // 機能が成功の認可レスポンスに足すパラメーターと Cookie（Session Management 1.0 §2 の `session_state` など）を加える。
  // トークンのパラメーターを後に置くので、機能が同じ名前を返しても、トークンの値は変わらない。
  const extras = await sessionResponseExtrasOf(session.sessionId, {
    clientId: transaction.clientId,
    redirectUri: transaction.redirectUri,
  });
  return answer({ ...extras.parameters, ...issued.parameters }, extras.cookies);
}
```

同じステップで、トークンの発行が `AuthorizationError` で失敗したときは、`answer()` にエラーのパラメーターだけを渡し、フックを読みません。
ハイブリッドフローの `issue-hybrid-response.ts` も同じ形です。

エラーの応答を組み立てる場所（`buildErrorResponse()` を呼ぶ 4 つのステップ、同意の拒否、同意のステップのトークンの発行の失敗）からは、フックを読みません。
レスポンスタイプのハンドラは、発行できないときに投げるので、投げたときには `extras` を使いません。
成功の応答とエラーの応答で扱いを分ける理由は、`session_state` を返すことを求める強さの違いです。

> When the OP supports session management, it MUST
> also return the Session State as an additional "session_state"
> parameter in the Authentication Response and SHOULD also return the
> Session State as an additional "session_state" parameter in the
> Authentication Error Response.
>
> — OIDC Session Management 1.0 §2

エラーの応答には付けない案 A を、2026-12-15 に人が選びました。
比べた案は、ケース [エラーの応答の session_state](./session-state-in-error/) にあります。

採らなかった形は、次の 3 つです。

- 機能が、パイプラインの owner block で応答に `session_state` を足す形です。成功の応答を組み立てる場所は、認可エンドポイント、同意、インプリシットフロー、ハイブリッドフローのステップの中にあり、パイプラインのファイルには出ていません。[CLI で選べるログアウトの機能を分ける](../cli-features/) が、同じ理由でフックを選んでいます。
- レスポンスモードの側で `session_state` を足す形です。レスポンスモードは成功の応答とエラーの応答の両方を運び、どのクライアントのどのセッションの応答かを受け取りません。
- レスポンスタイプのハンドラが、`sessionResponseExtrasOf()` を自分で呼ぶ形です。上に書いたモジュールの循環が起きます。

### ログアウトでブラウザ状態の Cookie を上書きする

ログアウトのエンドポイントは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) が base の `session-end.ts` に置いた `endBrowserSession()` で、セッションを削除した後に機能の `session.ended` を呼び、返った Cookie を応答に足します。
この機能の `session.ended` は、上の `overwriteBrowserState()` です。
返した Cookie は、`post_logout_redirect_uri` への 302、ログアウトした画面、フロントチャネルの iframe を並べた画面のどれにも付きます（`rp-initiated-logout` の `endpoints/logout/page.tsx`）。

`endBrowserSession()` は、ストアにセッションが見つからないときは機能を呼びません。
そのため、ストアでセッションの期限が切れた後のログアウトでは、ブラウザ状態の Cookie は書き換わりません。
この限りは、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の「比べた案」の後と、ライブラリのドキュメント（`docs/library-document/src/content/docs/guides/session-management.md`）に書きました。

### check_session_iframe を、2 つのステップを持つエンドポイントにした

check_session_iframe は、エンドポイント `check-session` として定義しました。
このエンドポイントは、iframe のページを返すステップと、メッセージの送り主のオリジンを確かめるステップを持ちます。

```ts title="apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/endpoint.ts"
import { defineEndpoint } from '../../../../endpoints/step.js';

/**
 * RP のページに埋め込まれる check_session_iframe のページを返し、そのページのスクリプトに、メッセージの送り主がクライアントの redirect_uri のオリジンかを答える。
 *
 * GET `/session/check` はページを返し、GET `/session/check/origin` は、オリジンが一致すれば 204 を、一致しなければ 403 を返す。
 * どちらの応答も保存させない（`Cache-Control: no-store`）。
 *
 * `--enable session-management` を付けて生成したときだけ含まれる。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export const endpoint = defineEndpoint({
  id: 'check-session',
  order: 175,
  label: 'check_session_iframe',
  path: '/session/check',
  methods: ['GET'],
  layer: 'browser',
  group: { id: 'session-management', label: 'Session Management 1.0' },
  spec: 'OpenID Connect Session Management 1.0 §3.2',
  feature: 'session-management',
  rearrangeable: false,
  // Defined before the first step: the values the page took out of the request (request.ts of the feature).
  initial: ['input'],
  steps: [
    'render-check-session-page',
    'check-message-origin',
  ],
  edges: {
    chain: false,
    extra: [
      { from: 'render-check-session-page', to: 'check-message-origin', label: 'iframe のスクリプトが尋ねる', kind: 'flow' },
    ],
  },
  journeys: [
    { from: 'authorize', to: 'check-session', label: 'session_state', kind: 'flow', order: 175 },
  ],
});
```

オリジンを確かめるステップは、クライアントの redirect_uri のオリジンのどれかと、送り主のオリジンが一致するかを返します。

```ts title="apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.ts（meta を除く）"
/** What the script of the check_session_iframe asks at GET /session/check/origin. */
export interface OriginCheckInput {
  /** The client_id of the message; null when the query has none. */
  clientId: string | null;
  /** The origin the message came from (MessageEvent.origin); null when the query has none. */
  origin: string | null;
}

/**
 * check_session_iframe に届いたメッセージの送り主のオリジンが、クライアントの redirect_uri のどれかのオリジンと一致すれば `true` を返す。
 *
 * `session_state` は、応答を受け取った redirect_uri のオリジンで計算するので、ほかのオリジンから届いたメッセージには iframe が計算せずに `error` を返す。
 * オリジンは、redirect_uri ごとに `originOf()` で求め、文字列として比べる。
 * `client_id` か `origin` が無いか空のとき、登録されていないクライアントのときは `false` を返す。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function checkMessageOrigin(
  deps: Pick<ProviderDependencies, 'clientResolver'>,
  input: OriginCheckInput,
): Promise<boolean> {
  const { clientId, origin } = input;
  if (!clientId || !origin) return false;
  const client = await deps.clientResolver.findClient(clientId);
  if (client === null) return false;
  return client.redirectUris.some((redirectUri) => originOf(redirectUri) === origin);
}
```

ページを返すステップ `renderCheckSessionPage()`（`steps/render-check-session-page.ts`）は、下の「iframe のスクリプトを ES5 で書き、SHA-256 を埋め込んだ」の `CHECK_SESSION_PAGE_HTML` を返すだけです。
どのクライアントのメッセージが届くかはページを返すときには分からないので、ページはどの OP でも同じです。

Hono のページは、2 つのステップに依存とリクエストの値を渡し、答えを HTTP の応答にします。

```ts title="apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.ts（ファイルの先頭の説明を除く）"
import { Hono } from 'hono';
import { dependenciesOf } from '../../../../endpoints/handler.js';
import { originCheckInputOf } from '../../request.js';
import { checkMessageOrigin } from './steps/check-message-origin.js';
import { renderCheckSessionPage } from './steps/render-check-session-page.js';

export const checkSessionPage = new Hono<{ Variables: Record<string, any> }>();

/**
 * check_session_iframe のページを、保存を禁じるヘッダーを付けて返す。
 *
 * どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けない。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
function handleCheckSessionPage(c: any): Response {
  c.header('Content-Type', 'text/html; charset=utf-8');
  c.header('Cache-Control', 'no-store');
  return c.body(renderCheckSessionPage());
}

/**
 * メッセージの送り主のオリジンがクライアントの redirect_uri のオリジンなら 204 を、そうでなければ 403 を返す。
 *
 * クライアントの redirect_uri が変わったときに古い答えを使わせないように、保存を禁じるヘッダーを付ける。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
async function handleOriginCheck(c: any): Promise<Response> {
  const expected = await checkMessageOrigin(dependenciesOf(c), originCheckInputOf(c.req.raw));
  c.header('Cache-Control', 'no-store');
  return c.body(null, expected ? 204 : 403);
}

checkSessionPage.get('/', handleCheckSessionPage);
checkSessionPage.get('/origin', handleOriginCheck);
```

`originCheckInputOf()`（機能の `request.ts`）は、リクエストの URL のクエリから `client_id` と `origin` を取り出し、無ければ `null` にします。
同じ名前のパラメーターが複数あれば、最初の値を使います。

計画では、オリジンを確かめる関数 `isExpectedOrigin()` を機能の直下の `origin.ts` に置き、ページのハンドラがクエリを読んで呼ぶとしていました。
実装では、ほかのエンドポイントと同じ形にそろえました。
OP のコードは、フレームワークに触れてよい「縁」（`page.ts`、マッパーの `request.ts`、Next.js の `route.ts` など）と、触れない「共有」（ステップと、その下の関数）に分かれ、`lint-provider-layers` が分け方を検査します。
オリジンを確かめる関数とページの HTML を返す関数を共有の側のステップにし、`endpoint.ts` にステップの並びを書いたので、`maronn-oidc graph --detail steps --endpoint check-session` と地図に、2 つのステップが箱として出ます。
ページの応答に `Cache-Control: no-store` を付けたのは、ページを返すハンドラも、オリジンを確かめるハンドラと同じく、ブラウザとキャッシュに応答を残させないためです。

Next.js では、2 つのルートを `apps/nextjs/src/app/(session-management)/session/check/route.ts` と `apps/nextjs/src/app/(session-management)/session/check/origin/route.ts` に置きました。
ステップ、マッパー、`endpoint.ts`（`(session-management)/session/check/endpoint.ts`）は、Hono と同じ内容です。

```ts title="apps/nextjs/src/app/(session-management)/session/check/origin/route.ts（ファイルの先頭の説明を除く）"
import { checkMessageOrigin } from '../../../../_oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin';
import { originCheckInputOf } from '../../../../_oidc-provider/features/session-management/request';
import { signingKeysUnavailable } from '../../../../_oidc-provider/http';
import { dependencies } from '../../../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * メッセージの送り主のオリジンがクライアントの redirect_uri のオリジンなら 204 を、そうでなければ 403 を返す。
 *
 * クライアントの redirect_uri が変わったときに古い答えを使わせないように、保存を禁じるヘッダーを付ける。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  const expected = await checkMessageOrigin(deps, originCheckInputOf(request));
  return new Response(null, { status: expected ? 204 : 403, headers: { 'Cache-Control': 'no-store' } });
}
```

Next.js の 2 つのルートは、署名鍵を読めないときに 503 の `server_error` を返します。
Hono では、リクエストの依存を組み立てるミドルウェアが同じ応答を返すので、2 つの雛形の振る舞いがそろいます。

OP は `X-Frame-Options` も CSP の `frame-ancestors` も付けていないので、このページは RP のページに埋め込めます（`apps/hono/src` と `apps/nextjs/src` を検索して確かめました）。
`page.test.ts` と Next.js の `route.test.ts` は、ページの応答に `X-Frame-Options` と `Content-Security-Policy` が無いことを確かめています。

このルートには、誰でも、あるオリジンがあるクライアントの redirect_uri のオリジンかを尋ねられます。
redirect_uri は認可リクエストの URL にも現れる値なので、このルートで新しく明かす情報は小さいと考えました。

### iframe のスクリプトを ES5 で書き、SHA-256 を埋め込んだ

iframe のページは、`message` の受け口を持つスクリプトだけの HTML です。
スクリプトの関数は、文字列の定数 `CHECK_SESSION_FUNCTIONS` に置きました。
テストは、この定数をそのまま動かすので、ページで動くのと同じ文字列を確かめます。
`message` の受け口 `receive()` と、サーバーにオリジンを尋ねる `checkOrigin()` は、次のとおりです。

```js title="apps/hono/src/oidc-provider/features/session-management/check-session-iframe.ts（CHECK_SESSION_FUNCTIONS の checkOrigin、reply、receive）"
  function checkOrigin(clientId, origin, callback) {
    var key = origin + ' ' + clientId;
    if (Object.prototype.hasOwnProperty.call(verdicts, key)) {
      callback(verdicts[key]);
      return;
    }
    var request = new XMLHttpRequest();
    request.onreadystatechange = function () {
      if (request.readyState !== 4) return;
      if (request.status === 204 || request.status === 403) verdicts[key] = request.status === 204;
      callback(request.status === 204);
    };
    request.open('GET', originCheckUrl(clientId, origin), true);
    request.send();
  }

  function reply(e, stat) {
    if (!e.source) return;
    try {
      e.source.postMessage(stat, e.origin);
    } catch (ignored) {
      return;
    }
  }

  function receive(e) {
    var data = e.data;
    var space = typeof data === 'string' ? data.lastIndexOf(' ') : -1;
    var clientId = space > 0 ? data.substring(0, space) : '';
    var sessionState = space > 0 ? data.substring(space + 1) : '';
    var dot = sessionState.indexOf('.');
    if (space <= 0 || dot <= 0 || dot === sessionState.length - 1 || sessionState.indexOf('.', dot + 1) !== -1) {
      reply(e, 'error');
      return;
    }
    var salt = sessionState.substring(dot + 1);
    var origin = e.origin;
    checkOrigin(clientId, origin, function (expected) {
      if (!expected) {
        reply(e, 'error');
        return;
      }
      var browserState = readCookie(COOKIE_NAME);
      if (browserState === null) {
        reply(e, 'error');
        return;
      }
      var computed = sha256Hex(clientId + ' ' + origin + ' ' + browserState + ' ' + salt) + '.' + salt;
      reply(e, computed === sessionState ? 'unchanged' : 'changed');
    });
  }
```

同じ定数には、ほかに次の関数があります。

- `readCookie()`：`document.cookie` から名前の一致する値を返し、無ければ `null` を返します。
- `originCheckUrl()`：ページの URL のパスの後に `/origin` を付け、`client_id` とオリジンをクエリにします。OP を issuer のパスの下に置いても、ページと同じ場所のルートに尋ねられます。
- `sha256Hex()` と `utf8Bytes()`：スクリプトに埋め込んだ SHA-256 の実装です。文字列を UTF-8 にしてから計算し、16 進数で返します。サーバーの `computeSessionState()` も `TextEncoder` で UTF-8 にしてから計算するので、同じ値が出ます。

ページの HTML は、関数を自分のスコープに閉じ込め、`receive()` を `message` の受け口にするスクリプトを、そのまま埋め込みます。

```ts title="apps/hono/src/oidc-provider/features/session-management/check-session-iframe.ts（CHECK_SESSION_SCRIPT と CHECK_SESSION_PAGE_HTML）"
/** The script of the page: the functions in a scope of their own, and receive() as the listener of the message event. */
export const CHECK_SESSION_SCRIPT = `(function () {
  'use strict';
${CHECK_SESSION_FUNCTIONS}
  window.addEventListener('message', receive, false);
}());`;

/** The HTML of the page of the check_session_iframe: the script and nothing else to show. */
export const CHECK_SESSION_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>check_session_iframe</title>
</head>
<body>
<script>
${CHECK_SESSION_SCRIPT}
</script>
</body>
</html>
`;
```

受け口が何を返すかの根拠は、ケース [check_session_iframe の応答](./check-session-iframe/) にあります。
Cookie を読めないときに `error` を返すのは、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で人が選んだ案 A の形です。

計画の抜粋から、次の点を変えました。

- 形の正しくないメッセージの見分け方を細かくしました。計画は `.` の後が空でないことだけを見ていましたが、実装は、`session_state` に `.` がちょうど 1 つあり、その前のハッシュと後のソルトがどちらも空でないことを確かめます。形が正しくなければ、サーバーに尋ねずに `error` を返します。
- サーバーの答えを覚えるのは、204 と 403 のときだけにしました。ほかの状態コードでは `error` を返し、次のメッセージで尋ね直します。サーバーが一時的に答えられなかったときに、その答えを覚え続けないためです。
- 返事を送る `reply()` は、`e.source` が無いときは何もせず、`postMessage()` が投げたエラーは握りつぶします。RP のページが閉じた後に届いた答えで、iframe のスクリプトを止めないためです。
- 関数は、`CHECK_SESSION_SCRIPT` の関数の本体として字下げしました。関数の目録を作る道具はテンプレートリテラルの中もコードとして読むので、字下げしないと、スクリプトの関数をこのモジュールの関数と取り違え、`lint-function-docs` が落ちたからです。

この形にした理由は、次のとおりです。

- iframe は、ページを読み込むときには、どのクライアントのメッセージが届くかを知りません。RP は `check_session_iframe` の URL をそのまま読み込み、OIDF Conformance Suite もそうします。そのため、オリジンは、メッセージが届いてからサーバーに尋ねます。
- スクリプトは、ES5 の構文だけで書きました。OIDF Conformance Suite のブラウザ HtmlUnit は独自の JavaScript エンジンで動き、新しい構文をどこまで実行できるかを確かめていなかったからです。`check-session-iframe.test.ts` は、スクリプトから文字列とコメントを除いた後に、`let`、`const`、`class`、アロー関数、テンプレートリテラル、スプレッドの構文が無いことを確かめます。`apps/hono` に JavaScript の構文解析器が無いので、字句で確かめる形にしました。
- SHA-256 は、`crypto.subtle.digest()` を使わずにスクリプトに埋め込みました。計画の調べで HtmlUnit のソースを読んだところ、`crypto.subtle.digest()` の SHA-256 に対応していましたが、実際に動かしてはいませんでした。埋め込めばブラウザの対応に頼らずに済みますが、スクリプトは長くなります。`check-session-iframe.test.ts` は、空の文字列、ブロックの境目をまたぐ長さ、日本語、サロゲートペア、対になっていないサロゲートで、埋め込んだ実装と `crypto.subtle` の値が一致することを確かめます。

2026-12-15 に、実装した後のサンプル `hono-cloudflare` に対し、Session OP の認定計画を手元で 6 つの `response_type` ごとに走らせました。
2 つのモジュールはどれも PASSED で終わり、Suite の HtmlUnit の中で、このスクリプトがログインの後に `unchanged`、ログアウトの後に `changed` を返しました。

採らなかった形は、次の 3 つです。

- iframe のページに、すべてのクライアントの redirect_uri のオリジンを埋め込む形です。クライアントの一覧がどのページからも読めるようになり、動的クライアント登録で増えたクライアントのために、ページを返すたびにすべてのクライアントを読むことになります。
- iframe の URL にクライアント ID を付けてもらい、そのクライアントのオリジンだけを埋め込む形です。RP は `check_session_iframe` の URL をそのまま読み込むので、クライアント ID は付きません。
- オリジンを確かめず、計算し直した値が合わなければ `changed` を返す形です。ほかのオリジンから届いた値は計算し直しても合いませんが、仕様は、ほかのオリジンからのメッセージを拒むことを求めています（ケース [check_session_iframe の応答](./check-session-iframe/)）。

### 新しいエンドポイントに合わせて、地図とテストの準備を足した

新しいエンドポイントには、地図、生きた OP、E2E のための準備も要りました。

```diff lang="ts" title="packages/live-op/src/relay.ts（OP_ROUTES）"
   '/ciba/*',
   '/logout',
   '/logout/*',
+  '/session/check',
+  '/session/check/*',
 ];
```

- `packages/live-op/src/relay.ts` の `OP_ROUTES` と、`apps/map/wrangler.jsonc` の `assets.run_worker_first` に、`/session/check` と `/session/check/*` を足しました。`run_worker_first` に無いと、地図のサイトでは、`GET /session/check` に OP の iframe ではなく地図のページが返ります。
- `packages/test-catalog/src/scenarios/interaction.ts` に、ページを開くシナリオ（200）、登録されたオリジンを確かめるシナリオ（204）、登録されていないオリジンを確かめるシナリオ（403）を足し、`packages/live-op/src/scenarios/interaction.ts` に、それぞれのリクエストのレシピを足しました。地図の検査（check-map）は、エンドポイントごとのシナリオを求めます。
- `apps/map/changes/logout-profiles.md` に、足した関数と変えた関数ごとの節を足しました。
- `tests/e2e/specs/session-management.spec.ts` を足しました。E2E のクライアントでログインし、コールバックの `session_state` とブラウザ状態の Cookie を確かめ、クライアントのページに埋め込んだ iframe が、ログアウトの前に `unchanged`、後に `changed`、ほかのオリジンのページに `error` を返すことを確かめます。ディスカバリに `check_session_iframe` が無い OP では、どのテストも飛ばします。
- E2E の OP（`apps/hono` と `apps/nextjs`）は、すべての機能を有効にしているので、成功の認可レスポンスに `session_state` が付きます。応答のパラメーターの並びを確かめていた `implicit-flow.spec.ts`、`hybrid-flow.spec.ts`、`jarm.spec.ts` は、ディスカバリに `check_session_iframe` があるときだけ、`session_state` も並びに入れるようにしました。
- `samples/hono-cloudflare/package.json` の `generate` に `--enable session-management` を足しました。tests/conformance のログアウトの計画は、このサンプルで走ります。
- ライブラリのドキュメントに `session-management.md` を足しました。最初は `experimental/` の下に置き、4 つの機能を拡張機能にしたときに `guides/` の下へ移しました。サードパーティの Cookie を拒むブラウザでは iframe が `error` を返すこと、本番では Back-Channel Logout を併用することを書きました。

## 検討事項

この方針の中で、OP の振る舞いを決める必要があったところを、読む順に並べます。

- [成功の応答に session_state を付ける](./session-state-in-response/)：「ブラウザ状態の値と Cookie、session_state を返す関数を browser-state.ts に置いた」の `sessionStateResponseOf()` と、それを呼ぶ 4 つのステップから出てきた検討です。成功の認可レスポンスのすべてに付けることを、仕様どおりと見立てて実装しました。オリジンを持たない redirect_uri の扱いと、`openid` を含まない認可リクエストへの応答の扱いも、ここに書きました。
- [エラーの応答の session_state](./session-state-in-error/)：エラーの応答を組み立てる場所からフックを読まないところから出てきた検討です。エラーの応答に付けるのは、仕様が SHOULD で求めることなので、選ぶ必要がありました。2026-12-15 に問い 9 の後半として尋ね、人が選んだ、成功の応答にだけ付ける案 A のとおりに実装しました。
- [OP のブラウザ状態の置き場所](./browser-state-cookie/)：`browserStateOf()`、`buildBrowserStateCookie()`、`overwriteBrowserState()` と、iframe の `readCookie()` から出てきた検討です。サードパーティの Cookie を拒むブラウザでは、どの置き場所でも iframe が状態を読めないことがあるので、そのときの返事とログアウトでの変え方を含めて選ぶ必要がありました。2026-12-15 に問い 9 として尋ね、気になる点が返されて案を出し直した後、人が選んだ案 A のとおりに実装しました。
- [check_session_iframe の応答](./check-session-iframe/)：iframe のスクリプトの `receive()`、ステップの `checkMessageOrigin()`、ディスカバリの `check_session_iframe` から出てきた検討です。オリジンを確かめること、`changed` と `unchanged` を返すこと、`https` の URL を載せることを、仕様どおりと見立てて実装しました。Cookie を読めないときの返事は、前のケースで選んだ案 A に従います。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) の案 A に合わせて、`computeSessionState()` と `originOf()` を `packages/experimental` からこの機能の `session-state.ts` へ移し、機能のコメントから実験的な機能だという断り書きを消した。振る舞いは変えていない。
