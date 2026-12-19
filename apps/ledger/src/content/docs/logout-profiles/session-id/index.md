---
title: "ID Token に sid を入れる"
description: ブラウザのセッション ID の SHA-256 から sid を作る関数を共有の session.ts に、ID Token に入れる sid を決める関数を logged-in-clients.ts に足し、Front-Channel Logout か Back-Channel Logout を有効にした OP で、ID Token を署名する 3 か所がその値を入れるようにした実装。
status: implemented
focus: [ idtoken ]
prs: [320]
---

## このページを読む目的

ログアウトの機能が使う土台のうち、ID Token の `sid` をどう作り、どこで入れたかを、コードで確かめるためのページです。
`sid` は、OP のブラウザのセッションを RP に示す値で、logout token とフロントチャネルの iframe の URI にも同じ値が入ります。
そのため、ID Token を署名するどの場所でも、ログアウトの通知を送る場所でも、同じセッションから同じ値が出るように実装しました。
計画から変えたところは「判断してほしいこと」に挙げ、変えた理由は「実装」の各手順に書きました。
読んだ後は、同じセッションにクライアントを記録する次のページ、[セッションにログインしたクライアントを記録する](../logged-in-clients/) へ進んでください。

## 判断してほしいこと

- `sid` を計算する `sessionIdClaimOf()` を共有の `session.ts` に、ID Token に入れる `sid` を決める `idTokenSidOf()` を `logged-in-clients.ts` に置き、ID Token を署名する 3 か所が、ペイロードを組み立てた後、署名の前に `idTokenSidOf()` の値を入れる形でよいか。core の `buildIdTokenPayload()` に `sid` を足す形は採っていません。
- 計画と違う、次の 3 点でよいか。
  - 機能の一覧（`identifiesSessionsOf(features)`）を読むところを、3 か所のそれぞれではなく、`idTokenSidOf()` の 1 か所にまとめました。
  - インプリシットフローとハイブリッドフローの ID Token を作る関数は、セッション ID ではなく、呼び出し元が `idTokenSidOf()` で決めた `sid` を受け取ります。この 2 つの関数のファイルから `features/enabled.ts` を読むと、モジュールの読み込みが循環し、認可エンドポイントのハンドラが定義の前に読まれるからです。
  - `sid` を入れるのは、`backchannel-logout` か `frontchannel-logout` を有効にした OP だけです。計画では、`session-management` も含めた 3 つの機能のどれかを有効にした OP としていました。問い 9 で人が選んだ案 A では、ブラウザ状態の値に `sid` を使わないので、`session-management` には `session.identifiesSessions` を付けませんでした。

OP の振る舞いは、3 つのケースで決めました。

- どの ID Token に `sid` を入れるかは、[ID Token に sid を入れる](./sid-in-id-token/) で、仕様が決めていると見立てて実装しました。その読み方でよいかを確かめてください。CIBA とデバイス認可グラントの ID Token に `sid` を入れないことも、このケースで確かめてください。この点は 2026-12-15 の問いに含めていません。
- `sid` の値の作り方は、[sid の作り方](./sid-derivation/) で決めました。2026-12-15 に会話で問い 4 として尋ね、人が選んだ、セッション ID の SHA-256 から作る案 A のとおりに実装しました。
- `offline_access` の refresh token で出し直す ID Token の扱いは、[offline の refresh token で出す ID Token の sid](./offline-refresh-sid/) で決めました。問い 4 の後半として尋ね、人が選んだ、`sid` を入れない案 A のとおりに実装しました。

後の 2 つのケースで、人に判断してほしいことは残っていません。

## いま見ているところ

図の「ID Token を発行する」の箱を扱います。
この箱は、OP の 2 か所にあります。
1 つは認可エンドポイントと同意の画面で、インプリシットフローとハイブリッドフローの ID Token を発行します。
もう 1 つはトークンエンドポイントで、認可コードと refresh token に対して ID Token を発行します。
ID Token に `sid` を入れることは、この対応で足しました。

手前の「認可リクエストを受け、エンドユーザーを認証する」で、OP はブラウザのセッションを作るか、`session_id` の Cookie から読みます。
そのセッション ID は、もともと認可コードとオンラインの refresh token に引き継がれ、認可エンドポイントのステップと同意の画面のステップにも渡っていました。
このページは、そのセッション ID から `sid` を作り、ID Token に入れます。

前のページ [登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) は、ログアウトのエンドポイントが、登録されていない `post_logout_redirect_uri` を受けたときに確認画面を出すようにしました。
このページから、ログアウトの機能が使う土台に入ります。
`sid` を入れるかどうかは、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `Feature` に足した `session.identifiesSessions` のフックと、それを読む `identifiesSessionsOf()` で切り替えます。
このフックを `true` にした機能は、`backchannel-logout` と `frontchannel-logout` の 2 つです。

後には、次のページが続きます。

- 次のページ [セッションにログインしたクライアントを記録する](../logged-in-clients/) は、同じセッション ID をキーにして、通知の宛先になるクライアントを記録します。クライアントを記録する `recordLoggedInClient()` は、このページの `idTokenSidOf()` と同じ `logged-in-clients.ts` にあり、同じ条件で動きます。
- ここで足した `sessionIdClaimOf()` は、ログアウトの側でも呼ばれます。base の `endBrowserSession()`（`session-end.ts`）が、終えるセッションのセッション ID から一度だけ計算し、機能の `session.ended` に渡します。[バックチャネルでログアウトを知らせる](../backchannel-logout/) は logout token の `sid` に、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は iframe の URI の `sid` パラメータに、その値を入れます。
- [check_session_iframe と session_state を出す](../session-management/) は、OP のブラウザ状態の値を、同じセッション ID から `browserStateOf()` で作ります。問い 9 で人が選んだ案 A のとおり、`sid` と同じ手順で、前に付ける文字列だけを `browser-state:` に変えた別の値です。`sessionIdClaimOf()` は使いません。

## 実装

`sid` の作り方は、ケース [sid の作り方](./sid-derivation/) で、2026-12-15 に人が選んだ案 A のものです。
トークンエンドポイントが `offline_access` の refresh token の ID Token に `sid` を入れないのは、ケース [offline の refresh token で出す ID Token の sid](./offline-refresh-sid/) で、同じ日に人が選んだ案 A のものです。

以下のファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/` の下の同じ場所にも、同じ内容で置きました。
共有の層のファイルは 2 つの木で同じでなければならないからです（`.github/scripts/lint-provider-layers.mjs`）。
2 つの木のファイルの違いが、import の `.js` の拡張子だけであることを、ファイルを比べて確かめました。

### sid を計算する関数を共有の session.ts に足した

`session.ts` は、session resolver が読むリクエストの値の型（`SessionRequestInput`）を持つ、共有の層のファイルです。
ここに、セッション ID から `sid` を作る関数を足しました。

```ts title="apps/hono/src/oidc-provider/session.ts（sessionIdClaimOf）"
/**
 * ブラウザのセッションをクライアントに示す `sid` の値を、セッション ID から計算して返す。
 *
 * 値は、`sid:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字である。
 * セッション ID は `session_id` の Cookie の値そのもので、持っていればそのエンドユーザーとして SSO を受けられるので、ID トークンやログアウトの通知にはそのまま入れない。
 * SHA-256 は一方向なので、`sid` からセッション ID は求められない。
 * 同じセッション ID からは同じ値が返るので、認可エンドポイント、トークンエンドポイント、ログアウトのエンドポイントのどこで計算しても、ID トークンと通知の `sid` が揃う。
 * 前に付ける `sid:` は、ほかの用途で同じセッション ID の SHA-256 を計算しても、`sid` と同じ値にならないようにするためのものである。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.1
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function sessionIdClaimOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sid:${sessionId}`));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
```

ファイルの先頭の説明にも、クライアントに示す値はセッション ID ではなく、この関数の値だと書き足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/session.ts（ファイルの先頭の説明）"
  * provider.ts. Once a member is added, the type check requires it.
+ *
+ * The session id is the value of the session cookie, and whoever presents it
+ * is signed in as the End-User. What the provider tells the clients about a
+ * session (the sid of OIDC Front-Channel Logout 1.0 and Back-Channel Logout
+ * 1.0) is sessionIdClaimOf() of it, never the session id itself.
  */
```

Web Crypto の `crypto.subtle.digest()` は、Node.js、Cloudflare Workers、Next.js のどれでも使えます。
共有の層のファイルは Hono や Next.js を import できないので、標準の API だけで書きました。

同じ手順の関数は、kv と sql のストアにもあります（`db/kv/stores.ts` と `db/sql/stores.ts` の `hashKey()`）。
どちらも export されておらず、base は db の種類のファイルを `db/index.ts` 越しにしか import できないので、使い回さずに `session.ts` に書きました。
core の `sha256()` も同じ手順ですが、`apps/hono/src/oidc-provider/core/index.ts` から export されていません。

採らなかった形は、core の `buildIdTokenPayload()` の入力に `sid` を足し、core の中で `sid` を入れる形です。
この形なら、`claims` パラメータで `sid` を求められてもエンドユーザーのクレームから取らないように、core の `ID_TOKEN_OWN_CLAIMS` にも足せます。
その代わり、core が公開する API が変わるので、core の changeset と、生成するコードが求める core の版の下限を上げる変更が要ります。
3 つの機能は、どれも `--enable` で選んだときだけ生成する拡張機能で、処理をすべて生成するコードに置くので、この変更も生成するコードの中に収め、core は変えていません。

### ID Token に入れる sid を決める関数を logged-in-clients.ts に置いた

計画では、ID Token を署名する 3 か所が、それぞれ `identifiesSessionsOf(features)` を読み、`sessionIdClaimOf()` を呼ぶ形でした。
実装では、その判断を `idTokenSidOf()` の 1 か所にまとめ、3 か所は、この関数が返した値を入れるだけにしました。

```ts title="apps/hono/src/oidc-provider/logged-in-clients.ts（idTokenSidOf）"
/**
 * ID トークンに入れる `sid` を返す。
 *
 * 機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ、セッション ID から計算した値（`sessionIdClaimOf()`）を返す。
 * それ以外のときは `undefined` を返す。
 * セッション ID がないとき（`offline_access` のリフレッシュトークン、`sessionId` を返さない `sessionResolver` など）も `undefined` を返す。
 * トークンエンドポイント、認可エンドポイント、同意のエンドポイントの ID トークンは、どれもこの値を入れるので、同じセッションの ID トークンの `sid` は揃う。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec OIDC Back-Channel Logout 1.0 §2.1
 */
export async function idTokenSidOf(sessionId: string | undefined): Promise<string | undefined> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return undefined;
  return sessionIdClaimOf(sessionId);
}
```

`features` は、OP で有効にした機能の一覧（`features/enabled.ts`）です。
`identifiesSessionsOf()` は、一覧のどれかの機能が `session.identifiesSessions` を `true` にしていれば `true` を返します。

置き場所を `session.ts` にしなかったのは、`session.ts` が、機能のファイルを含む多くのモジュールから import されるからです。
`session.ts` から `features/enabled.ts` を読むと、それらのモジュールのすべてが `features/enabled.ts` に届きます。
次の手順で書く読み込みの循環を避けるため、`session.ts` は機能の一覧を読まない形にしました。
`logged-in-clients.ts` は、同じ条件でセッションにクライアントを記録する `recordLoggedInClient()` を置いた base のファイルです。
`recordLoggedInClient()` は、次のページ [セッションにログインしたクライアントを記録する](../logged-in-clients/) が示します。

### インプリシットフローとハイブリッドフローは、呼び出し元から sid を受け取る

計画では、インプリシットフローとハイブリッドフローの ID Token を作る関数（それぞれの `tokens.ts`）が、受け取ったセッション ID と、`features/enabled.ts` の機能の一覧から `sid` を決める形でした。
実装してから、この形がモジュールの読み込みを循環させることが、レビューで分かりました。
`features/enabled.ts` は機能ごとの `feature.ts` を読み込み、`feature.ts` はレスポンスタイプのハンドラ（`response-type.ts`）の値を、モジュールの最上位で読みます。
ハンドラのファイルが `tokens.ts` を通して `features/enabled.ts` に届くと、ハンドラのファイルを最初に読み込んだときに、`feature.ts` が、まだ定義されていないハンドラを読みます。
tsx でインプリシットフローのハンドラのファイルを最初に読み込むと、`Cannot access 'implicitResponseTypeHandler' before initialization` で止まりました。

そこで、2 つの `tokens.ts` は `features/enabled.ts` を読まず、呼び出し元が決めた `sid` を受け取るようにしました。
入力の `session` の型は変えていません。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/implicit-flow/tokens.ts（抜粋）"
@@ ImplicitTokensInput @@
   /** The scope the End-User granted, after the scope policy (scopes.ts). */
   grantedScope: string[];
+  /**
+   * The sid the ID Token carries (OIDC Front-Channel Logout 1.0 §3,
+   * Back-Channel Logout 1.0 §2.1); undefined: no sid. The caller works it out
+   * with idTokenSidOf() (logged-in-clients.ts), which gives one only while a
+   * feature identifies the browser sessions.
+   */
+  sid: string | undefined;
 }
@@ issueImplicitTokens @@
-  const { responseType, responseParams, session, grantedScope } = input;
+  const { responseType, responseParams, session, grantedScope, sid } = input;
@@
     userClaims,
     responseParams.claims,
   );
 
+  // 呼び出し元が `sid` を渡したとき（ログアウトの機能のどれかが有効なとき）は、`issue-id-token` ステップと同じく、セッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。
+  // 利用者のクレームを入れた後に入れるので、同じ名前のクレームがあってもこの値が残る。
+  // `sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
+  if (sid !== undefined) idTokenPayload.sid = sid;
+
   // 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。
```

ハイブリッドフローも同じ形です。
`HybridTokensInput` に同じ説明の `sid` を足し、`issueHybridTokens()` から、ID Token を署名する `issueHybridIdToken()` へ渡します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/hybrid-flow/tokens.ts（抜粋）"
@@ issueHybridTokens @@
       accessToken,
       subject: session.subject,
       authTime: session.authTime,
+      sid,
       responseParams,
       grantedScope,
@@ issueHybridIdToken @@
     subject: string;
     authTime: number;
+    /** The sid of the ID Token; undefined: no sid. */
+    sid: string | undefined;
     responseParams: AuthorizationResponseParams;
@@
     userClaims,
     responseParams.claims,
   );
 
+  // 呼び出し元が `sid` を渡したとき（ログアウトの機能のどれかが有効なとき）は、`issue-id-token` ステップと同じく、セッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。
+  // 利用者のクレームを入れた後に入れるので、同じ名前のクレームがあってもこの値が残る。
+  // `sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
+  if (sid !== undefined) idTokenPayload.sid = sid;
+
   // 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。
```

どちらの関数も、エンドユーザーのクレーム（インプリシットフローではスコープと `claims` パラメータ、ハイブリッドフローでは `claims` パラメータで求められたもの）をペイロードに入れた後で、`sid` を入れます。
そのため、エンドユーザーのクレームに同じ名前のものがあっても、`sid` の値が残ります。

2 つの関数を呼ぶのは、認可エンドポイントと同意の画面です。
認可エンドポイントでは、`issue-authorization-code` ステップが `idTokenSidOf()` で `sid` を決め、レスポンスタイプのハンドラに渡します。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts（ハンドラに渡すところ）"
  // 機能が応答するレスポンスタイプ（インプリシットフローの `id_token` や `id_token token` など、OIDC Core 1.0 §3.2）なら、その機能のハンドラの結果を返す。
  // ハンドラは、その機能の `feature.ts` の `authorize.responseTypes` に登録したものである。
  // 有効な機能の一覧はハンドラでは読まないので、ID トークンの `sid` はここで決めて渡す。
  // 機能が成功の認可レスポンスに足すもの（Session Management 1.0 §2 の `session_state` など）も、同じ理由でここで決めて渡す。
  // ハンドラは発行できないときに投げるので、結果が返ればクライアントにグラントを渡している。そこでセッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
  const responseType = responseTypeHandlerOf(transaction.responseType);
  if (responseType) {
    const outcome = await responseType.respond(deps, {
      ...input,
      sid: await idTokenSidOf(session.sessionId),
      extras: await sessionResponseExtrasOf(session.sessionId, {
        clientId: transaction.clientId,
        redirectUri: transaction.redirectUri,
      }),
    });
    await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
    return outcome;
  }
```

ハンドラの入力の型 `AuthorizationResponseInput`（`endpoints/authorize/response-type.ts`）には、`sid: string | undefined` を省けないメンバーとして足しました。
ハンドラ（`implicitResponseTypeHandler` と `hybridResponseTypeHandler`）は、受け取った `sid` を `tokens.ts` の関数へそのまま渡します。
`extras` は、[check_session_iframe と session_state を出す](../session-management/) が同じ理由でここに置いた、`session_state` を渡すメンバーです。
`recordLoggedInClient()` の呼び出しは、次のページが扱います。

同意の画面では、インプリシットフローとハイブリッドフローのステップ（`issue-implicit-response.ts` と `issue-hybrid-response.ts`）が、自分で `idTokenSidOf()` を呼びます。
どの `feature.ts` もこの 2 つのステップを import しないので、ここから `features/enabled.ts` に届いても循環しません。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts（抜粋）"
+import { idTokenSidOf } from '../../../logged-in-clients.js';
@@ issueImplicitConsentResponse @@
       responseParams,
       session,
       grantedScope,
+      // ログインで確立したか再利用したセッションの `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。
+      sid: await idTokenSidOf(session.sessionId),
     });
```

`issue-hybrid-response.ts` も、同じ形で `issueHybridTokens()` に `sid` を渡します。

ハイブリッドフローでは、認可エンドポイントとトークンエンドポイントが、同じ認可コードについて 2 つの ID Token を発行します。
認可エンドポイントはセッションのセッション ID から、トークンエンドポイントは認可コードに保存した同じセッション ID から `sid` を計算するので、2 つの値が揃います。

レビューでは、もう一つの直し方も挙がりました。
ハンドラの `respond` を関数宣言にし、ハンドラのオブジェクトを `feature.ts` で組み立てる形です。
関数宣言は定義の前から呼べるので、循環が残っても止まりません。
実装では、循環そのものを無くす形を選び、ハンドラのファイルと、そこから読むファイルが `features/enabled.ts` に届かないようにしました。
循環が戻ったときに気付けるように、それぞれの `response-type.test.ts` に、ハンドラのファイルを最初に読み込むテストを足しました。

### トークンエンドポイントで sid を入れた

認可コードと refresh token の、どちらのグラントの ID Token も、トークンエンドポイントの `issue-id-token` ステップが発行します。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.ts（抜粋）"
+import { idTokenSidOf } from '../../../logged-in-clients.js';
@@ issueIdToken @@
     acr,
     amr,
   });
 
+  // ログアウトの機能のどれかが有効なら、ブラウザのセッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。
+  // セッション ID を持つのは、認可コードと、オンラインのリフレッシュトークンである。
+  // `offline_access` のリフレッシュトークンはセッションに結び付かず、セッション ID を持たないので、`sid` を入れない。
+  // `sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
+  const sid = await idTokenSidOf(validatedRequest.sessionId);
+  if (sid !== undefined) idTokenPayload.sid = sid;
+
   // ID トークンに独自のクレームを加えるときは、署名する前のここでペイロードに加える（例: `idTokenPayload.tenant_id = await lookupTenant(subject);`）。
```

`validatedRequest.sessionId` は、core が組み立てる検証済みのリクエストのメンバーです。
認可コードのグラントでは、認可コードに保存したセッション ID が入ります。
refresh token のグラントでは、オンラインの refresh token に保存したセッション ID が入り、`offline_access` の refresh token では `undefined` です。
`offline_access` の refresh token がセッション ID を持たないのは、`decide-refresh-token-issuance` ステップ（`features/refresh-token/steps/`）が、`offline_access` を持つグラントの refresh token をセッションに結び付けないからです。
ステップはもともと `validatedRequest` を受け取っているので、ステップの `meta` の `consumes` は変わりません。

`sid` の後には、独自のクレームを足す場所を示すコメントが続きます。
最初の実装では、このステップのコメントにも、利用者のクレームより後に入れるので同じ名前のクレームがあっても `sid` が残る、と書いていました。
このステップのペイロードには利用者のクレームが入らず、後に続く独自のクレームが `sid` を置き換えられるので、レビューでその誤りが挙がりました。
コメントは、独自のクレームを足すときに `sid` を上書きしない、と書き直しました。

### どの ID Token に sid が入るか

`backchannel-logout` か `frontchannel-logout` を有効にした OP で、`sid` が入る ID Token は次のとおりです。
どちらも有効にしない OP では、どの ID Token にも入りません。

| ID Token を発行する場所 | セッション ID の出どころ | `sid` |
| --- | --- | --- |
| トークンエンドポイント（`authorization_code`） | 認可コードの `sessionId` | 入る |
| トークンエンドポイント（`refresh_token`、オンライン） | refresh token の `sessionId` | 入る |
| トークンエンドポイント（`refresh_token`、`offline_access`） | 無い | 入らない |
| インプリシットフローとハイブリッドフロー（認可エンドポイント） | core の `SessionInfo` の `sessionId` | 入る |
| インプリシットフローとハイブリッドフロー（同意の画面） | `AuthSessionInfo` の `sessionId` | 入る |
| CIBA、デバイス認可グラント | 無い | 入らない |

CIBA とデバイス認可グラントは、それぞれの機能のステップ（`dispatch-ciba.ts` と `dispatch-device-code.ts`）で ID Token を署名します。
この対応は、その 2 つのステップを変えていません。

利用者が `sessionResolver` を差し替え、`sessionId` を返さない実装にしたときは、その resolver から読んだセッションで発行する ID Token（SSO と `prompt=none`）に `sid` が入りません。
core の `SessionInfo` の説明は、`sessionId` を省いてよく、そのときはオンラインの refresh token を発行しないと書いています。
`sid` も、それと同じに扱いました。
ログイン画面でログインした直後の ID Token には、ログインのステップが作ったセッション ID から `sid` が入ります。

`session.ts` と `logged-in-clients.ts` は base のファイルなので、ログアウトの機能を有効にしない OP にも生成されます。
例えば、ログアウトの機能を有効にせずに生成した `samples/express-flyio` にも、`logged-in-clients.ts` があります。
そのときは `identifiesSessionsOf(features)` が `false` を返すので、ID Token はこの対応の前と同じです。
Hono と Next.js のアプリ（`features/enabled.ts`）は、3 つの機能をすべて有効にしているので、そのアプリの ID Token には `sid` が入ります。

### テストと変更メモ

テストは、Hono の側に書きました。
Next.js の雛形は、ここで変えたファイルと同じ内容のファイルを持ち、これらのファイルのテストを置いていないので、Hono のテストが両方の内容を確かめます。

- `apps/hono/src/oidc-provider/session.test.ts`（新しいファイル）：`sessionIdClaimOf()` の値を確かめます。中身は、ケース [sid の作り方](./sid-derivation/) の「確かめ方」に書きました。
- `apps/hono/src/oidc-provider/logged-in-clients.test.ts`（新しいファイル）：`idTokenSidOf()` が、`identifiesSessions` を持つ機能があるときだけ `sessionIdClaimOf()` の値を返し、機能が無いときと、セッション ID が無いときに `undefined` を返すことを確かめます。
- `apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts`：認可コードとオンラインの refresh token の ID Token に `sid` が入り、`offline_access` の refresh token の ID Token と、機能が無い一覧のときには入らないことを確かめます。
- `apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts`：レスポンスタイプのハンドラに `sid` を渡し、機能が無い一覧のときには渡さないことを確かめます。
- `features/implicit-flow/` と `features/hybrid-flow/` の `tokens.test.ts` と `response-type.test.ts`：渡された `sid` を ID Token に入れ、渡されなければ入れないことを確かめます。
- `features/implicit-flow/steps/issue-implicit-response.test.ts` と `features/hybrid-flow/steps/issue-hybrid-response.test.ts`：同意の画面で発行する ID Token に、機能があるときだけ `sid` が入ることを確かめます。
- 2 つの `response-type.test.ts` の `Loading`：ハンドラのファイルを最初に読み込んでも、機能の `authorize.responseTypes` にハンドラが入ることを確かめます。読み込みの循環が戻ると、このテストが落ちます。

計画では、機能の一覧を `vi.mock` で `features/enabled.js` ごと差し替えるとしていました。
実装では、`features/feature.js` の `identifiesSessionsOf()` だけを差し替え、テストが一覧を置いたときはその一覧で、置かないときはアプリの一覧で判断させました。
一覧そのものを差し替えないので、ほかのフック（`session_state` を足す `authorizationResponse` など）は、アプリの機能のものが動きます。
アプリの一覧には `backchannel-logout` があるので、もとからある `issue-id-token.test.ts` の認可コードのテストは、期待する ID Token に `sid` を足しました。

`identifiesSessionsOf()` そのもののテストは、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `features/feature.test.ts` に足しました。
関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` の、`sessionIdClaimOf`、`idTokenSidOf`、`issueIdToken`、`issueImplicitTokens`、`issueHybridTokens`、`issueHybridIdToken`、`issueAuthorizationCodeResponse`、`issueImplicitConsentResponse`、`issueHybridConsentResponse` の節に書きました。

## 検討事項

この方針の下にあるケースは 3 つです。
1 つ目でどの ID Token に `sid` を入れるかを確かめ、2 つ目で値の作り方を、3 つ目で `offline_access` の refresh token の扱いを決めました。

- [ID Token に sid を入れる](./sid-in-id-token/)：上の 3 か所で、どの ID Token に `sid` を入れるかから出てきた検討です。discovery でセッションの対応を示す OP が ID Token に `sid` を入れることは、仕様が決めていると見立て、合意を待たずに実装しました。根拠の条文は、そのケースに引きました。Session Management だけを有効にした OP に `sid` を入れないことと、CIBA とデバイス認可グラントの ID Token を外したことも、このケースに書きました。後者は仕様ではなくこの OP の作りによる判断なので、人に確かめてもらう点として残しています。
- [sid の作り方](./sid-derivation/)：上の `sessionIdClaimOf()` の中身から出てきた検討です。作り方に選ぶ余地が残ると見立てた理由は、そのケースの根拠に書きました。セッション ID の SHA-256 から作る案 A のほかに、乱数を保存する案、セッション ID をそのまま使う案、クライアントごとに値を変える案を比べました。2026-12-15 に会話で問い 4 として尋ね、人が案 A を選び、そのとおりに実装しました。
- [offline の refresh token で出す ID Token の sid](./offline-refresh-sid/)：上のトークンエンドポイントで、`idTokenSidOf()` がセッション ID の無いリクエストに `undefined` を返すところから出てきた検討です。`offline_access` の refresh token で出し直す ID Token に `sid` を入れない案 A のほかに、元のセッションの `sid` を保存して入れ続ける案と、ID Token を返さない案を比べました。問い 4 の後半として尋ね、人が案 A を選び、そのとおりに実装しました。

`sid` を計算する関数と決める関数の置き場所と、インプリシットフローとハイブリッドフローが `sid` を受け取る形は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、3 つの機能を実験的な機能から拡張機能に移したので、`packages/core` を変えなかった理由の書き方を合わせた。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
