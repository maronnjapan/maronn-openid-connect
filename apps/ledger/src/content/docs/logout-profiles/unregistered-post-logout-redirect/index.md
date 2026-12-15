---
title: "登録されていないリダイレクト先で確認画面を出す"
description: ログアウトのエンドポイントが、ヒントで確かめたクライアントのメタデータから登録された post_logout_redirect_uris を読み、送られた値でリダイレクト先が決まらないときは、ヒントが正しくてもすぐにはログアウトせずに確認画面を出すようにした実装。
status: implemented
focus: [ redirectCheck, confirm ]
---

## このページを読む目的

ログアウトのエンドポイントの `processEndSessionRequest()` を、どう変えたかをコードで確かめるためのページです。
変えたところは 2 つあります。
登録された `post_logout_redirect_uris` を読む場所を、これまでの設定からクライアントのメタデータへ移したことと、送られた値でリダイレクト先が決まらないときに、確認画面へ回すようにしたことです。
読んだ後は、このページの下のケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) で、選ばれた振る舞いと根拠の条文を確かめてください。

## 判断してほしいこと

実装を終え、記録は人の確認を待っています。
次の点を確かめてください。

- 確認画面に回す条件を、experimental の package の `decideLogoutFlow()` に足さず、`processEndSessionRequest()` の中で、`resolvePostLogoutRedirect()` の結果から決めた形でよいか。
- 登録されていない値のときの確認画面を、ヒントが無いときと同じ結果（`LogoutOutcome` の `confirmation`）と同じ画面で出し、結果の種類も画面も足さなかった形でよいか。
- クライアントを `clientResolver.findClient()` で引くのを、`post_logout_redirect_uri` が送られ、ヒントのクライアントが決まったときだけにした形でよいか。計画では、ヒントのクライアントが決まれば、値が送られていなくても引く形でした。

計画で直すとしたコメントとドキュメントのうち、直していない箇所があります。
どこかは、「実装」の最後の手順に書きました。

OP の振る舞いは、2 つのケースで実装の前に合意した案 A のとおりです。

- 登録されていない値が送られたときに OP が何をするかは、このページのケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) が決めました。2026-12-15 に会話で問い 2 として尋ね、確認画面を出し、承認されたらログアウトして完了画面を出す案 A が選ばれました。
- 登録された値をクライアントのどこに置くかは、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) が決めました。2026-12-15 に会話で問い 3 として尋ね、クライアントのメタデータ（`RegisteredClient`）に置く案 A が選ばれました。

どちらのケースにも、選ぶ判断は残っていません。
ただし、このページのケースは、会話の問いに書いていなかった点を挙げ、合意したときの理解と合っているかを確かめるよう求めています。

## いま見ているところ

図の「post_logout_redirect_uri が登録されたものか」の分かれ道と、「ログアウトしてよいかをエンドユーザーに確かめる」の箱です。
分かれ道は、この対応で足しました。
変える前の OP は、`id_token_hint` がいまのセッションのエンドユーザーを示せば、送られた値が登録されていなくても、確かめずにセッションを終えていました。
この方針で、送られた値でリダイレクト先が決まらないリクエストは、「登録されていない」の矢印で確認の箱に進むようになりました。
確認の箱（確認画面）そのものは変えず、そこへ入る道が一つ増えただけです。

手前では、「id_token_hint がいまのセッションのエンドユーザーを示すか」の分かれ道が済んでいます。
この分かれ道は `decideLogoutFlow()` が決めていて、この方針では変えていません。
ヒントがいまのセッションのエンドユーザーを示さないリクエストは、そこでもう確認の箱に進んでいるので、この方針の分かれ道には来ません。
前の実装方針 [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) は、`post_logout_redirect_uris` とログアウトの URI をクライアントのどこに置き、登録のときにどう確かめるかを決めています。
このページは、そのページが足した読み取りの関数 `postLogoutRedirectUrisOf()` で、登録された値を読みます。

後には「セッションを終える」が続きます。
セッションを終えるときに、そのセッションでログインしたクライアントへログアウトを知らせる処理は、確認画面で承認されたときも含めて、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページが決めます。
次のページ [ID Token に sid を入れる](../session-id/) からは、3 つの機能が共通して使う土台を作ります。

## 実装

変えたのは、`rp-initiated-logout` の機能のステップ `processEndSessionRequest()` です。
承認のステップ `approveLogout()` がリダイレクト先を決めるところ、確認画面と完了画面に出す文言、ルートがステップを呼ぶところ（Hono の `page.tsx`、Next.js の `route.ts`）は、この方針では変えていません。

Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts` は、import の拡張子（`.js`）のほかは Hono のファイルと同じで、下の変更を同じように加えました。
CLI で生成するサンプル `samples/hono-cloudflare` の同じファイルは、手で直さず、作り直した CLI で再生成したので、Hono のファイルと同じ内容です。

### 登録された値を、ヒントで確かめたクライアントから読む

これまでは、登録された値を、クライアントとは別の設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` から、クライアント ID をキーにして読んでいました。
これを、ヒントで確かめたクライアントのメタデータから読むように変えました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（import、依存の型、リダイレクト先を決める部分）"
 import { buildClearedSessionCookie, parseSessionId } from '../../../../../cookies.js';
+import { postLogoutRedirectUrisOf } from '../../../client-metadata.js';
 import { buildLogoutConfirmationCookie } from '../../../cookies.js';
 import type { EndSessionRequestInput, LogoutOutcome } from '../outcome.js';
 import { step } from '../../../../../endpoints/step.js';
-import { rpInitiatedLogoutConfig } from '../../../config.js';
 import { idTokenHintJwks } from '../../../../../id-token-hint-jwks.js';
+import { endBrowserSession } from '../../../../../session-end.js';
 import type { ProviderDependencies } from '../../../../../dependencies.js';
@@
 export async function processEndSessionRequest(
-  deps: Pick<ProviderDependencies, 'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys'>,
+  deps: Pick<
+    ProviderDependencies,
+    'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys' | 'clientResolver' | 'outboundFetch'
+  >,
   input: EndSessionRequestInput,
 ): Promise<LogoutOutcome> {
@@
   // 検証できたクライアントが登録した URI と完全に一致するときだけ、`state` を付けてリダイレクト先にする（RP-Initiated Logout 1.0 §3）。
+  // 登録した URI は、クライアントのメタデータ（`postLogoutRedirectUrisOf()`）から読む。
+  // `post_logout_redirect_uri` が送られなかったときと、ヒントのクライアントが決まらないときは、リダイレクトしないので、クライアントを引かない。
   // 確認画面の経路でも承認のあとに同じ結果を使うので、分岐より前に決める。
   // リダイレクトするかどうかはヒントと完全一致だけで決まり、どちらの経路でログアウトしたかには左右されない。
+  const client =
+    request.postLogoutRedirectUri === undefined || decision.verifiedClientId === null
+      ? null
+      : await deps.clientResolver.findClient(decision.verifiedClientId);
   const redirectTo = resolvePostLogoutRedirect({
     postLogoutRedirectUri: request.postLogoutRedirectUri,
     state: request.state,
     verifiedClientId: decision.verifiedClientId,
-    registeredUris:
-      decision.verifiedClientId === null
-        ? []
-        : rpInitiatedLogoutConfig.postLogoutRedirectUris[decision.verifiedClientId] ?? [],
+    registeredUris: client ? postLogoutRedirectUrisOf(client) : [],
   });
```

`findClient()` は、core の `ClientResolver` の契約のメソッドで、登録されたクライアントの情報を返し、登録されていなければ `null` を返します。
`postLogoutRedirectUrisOf()` は、前の実装方針が `features/rp-initiated-logout/client-metadata.ts` に足した関数です。
静的なクライアントなら `postLogoutRedirectUris` のメンバーを、動的クライアント登録のクライアントなら `registrationMetadata` の `post_logout_redirect_uris` を返します。
`ProviderDependencies` は、変える前から `clientResolver` を持っていました。
ルートはステップに依存をまとめて渡している（Hono の `page.tsx` は `dependenciesOf(c)` を、Next.js の `route.ts` は `dependencies()` の値を渡す）ので、依存の型に `clientResolver` を足しても、ルートは変わっていません。
依存の型の `outboundFetch` と、import の `endBrowserSession` は、セッションを終える処理のために足したもので、後の手順で説明します。

クライアントを引くのは、`post_logout_redirect_uri` が送られ、ヒントのクライアントが決まったとき（`verifiedClientId` が `null` でないとき）だけにしました。
計画では、ヒントのクライアントが決まれば、値が送られていなくても引く形でした。
値が送られていなければ、`resolvePostLogoutRedirect()` は登録された値を見ずに `null` を返すので、引いても使いません。
そこで、使わない値のためにクライアントを引かない形にしました。

`registeredUris` は、`findClient()` が `null` を返したとき（登録を消されたクライアントなど）に空の配列になり、何も登録していないクライアントとして扱われます。
計画の `=== null` の比較ではなく、`client` が真かどうかで分けたので、契約に反して `undefined` を返す独自のリゾルバーでも、空の配列になります。

この部分の形は、ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で選ばれた案 A のものです。
そのケースは、値を `RegisteredClient` に置き、動的クライアント登録でも受け付け、これまでの設定を消すと決めています。

### 送られた値でリダイレクト先が決まらなければ、確認画面へ回す

確認画面に回すかどうかは、これまで `decideLogoutFlow()` が返した `requiresConfirmation` だけで決めていました。
これに、送られた値でリダイレクト先が決まらなかったか、という条件を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（確認の要否を決める部分）"
-  if (decision.requiresConfirmation) {
+  // 送られた `post_logout_redirect_uri` がリダイレクト先にならないとき（登録されていない値、登録された値にクエリを足した値）は、ヒントが現在のセッションのエンドユーザーを示していても、先に確認画面を出す。
+  // その値へはリダイレクトしない（RP-Initiated Logout 1.0 §3 の MUST NOT）が、エンドユーザーが OP からもログアウトできるようにする（§4 は、エラーを出すことも、ログアウトするかを尋ねることも OP に任せている）。
+  // 確認の Cookie のリダイレクト先は空になるので、承認のあとは完了画面を出す。
+  const requiresConfirmation =
+    decision.requiresConfirmation || (request.postLogoutRedirectUri !== undefined && redirectTo === null);
+
+  if (requiresConfirmation) {
     // 先にエンドユーザーに確認する（RP-Initiated Logout 1.0 §2 の MUST）。
     // ここでは何も削除せず、画面の文言もセッションの状態によって変えない。
     // 新しく作ったシークレットを `HttpOnly` の Cookie とフォームの隠しフィールドの `csrf_token` の両方に入れ、リダイレクト先は Cookie に入れる。
     const csrfSecret = generateRandomString(32);
     return {
       kind: 'confirmation',
       csrfToken: csrfSecret,
       cookies: [buildLogoutConfirmationCookie({ csrfSecret, redirectTo })],
     };
   }
```

条件は、送られた値と登録された値を比べ直さず、`resolvePostLogoutRedirect()` の結果（`redirectTo`）から決めます。
リダイレクト先が決まらないことと、確認画面に回すことを、同じ一度の完全一致の判定で決めるためです。
そのため、ヒントのクライアントを引けないときと、送られた値が登録された値と一致してもその値が相対 URI などで `URL` として解析できないとき（`resolvePostLogoutRedirect()` が `null` を返す）も、確認画面に回ります。
ヒントが正しくないリクエストでも `redirectTo` は `null` になりますが、そのときは `decision.requiresConfirmation` がもう `true` なので、結果は変わりません。

確認の Cookie には、これまでと同じく `redirectTo` を入れます。
この経路では `redirectTo` が `null` なので、Cookie のリダイレクト先は空になります。

計画では、足す条件を `unregisteredRedirect` という変数にして `if` に並べる形でした。
実装では、2 つの条件を合わせた `requiresConfirmation` という変数にしました。
振る舞いは同じです。

採らなかった形の一つは、条件を `decideLogoutFlow()` に足す形です。
`decideLogoutFlow()` が返す `verifiedClientId` がないと、登録された値を読めず、リダイレクト先も決まりません。
条件を `decideLogoutFlow()` に入れると、リダイレクト先を決めた後にもう一度呼ぶか、登録された値を引数で渡すことになり、`@maronn-openid-connect/experimental/rp-initiated-logout` が公開している関数の引数が変わります。
ステップに置いたので、experimental の package の関数は、引数も戻り値も変えていません。

もう一つは、`LogoutOutcome` に、登録されていない値のための結果の種類（たとえば `unregistered_redirect`）を足す形です。
その形では、Hono の `page.tsx`、Next.js の `route.ts`、アプリが差し替えたビューが、新しい種類を扱うことになります。
確認画面の文言は、どの経路で来ても同じにしています（`views.tsx` のコメント。画面の違いからセッションの状態を推し量らせないため）。
同じ画面を出すなら、同じ `confirmation` を返せば足ります。

関数の JSDoc は、すぐにログアウトする条件と、確認画面に回したときの承認の後の振る舞いに合わせて直しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（processEndSessionRequest の JSDoc）"
  * `id_token_hint` が OP の鍵で検証でき（`client_id` が送られたときは、その値がヒントの `aud` に含まれ）、現在の OP のセッションのエンドユーザーを示すときは、すぐにログアウトする。
- * OP のセッションを削除し、セッションの Cookie を消す Cookie を付けて、リダイレクト先があれば `redirect`、なければ `completed` を返す。
- * リダイレクト先は、要求された `post_logout_redirect_uri` が、ヒントのクライアントの登録した値と完全に一致するときだけ決まり、`state` を付ける。
+ * ただし、`post_logout_redirect_uri` が送られ、その値がリダイレクト先にならないときは、すぐにはログアウトせず、確認画面に回す。
+ * すぐにログアウトするときは、OP のセッションを削除して機能に渡し（`endBrowserSession()`）、セッションの Cookie を消す Cookie と機能が返した Cookie を付けて、リダイレクト先があれば `redirect`、なければ `completed` を返す。
+ * どちらにも、機能が返したフロントチャネルのログアウトの URI（`frontchannelLogoutUris`）を入れる。
+ * リダイレクト先は、要求された `post_logout_redirect_uri` が、ヒントのクライアントの登録した値（`postLogoutRedirectUrisOf()`）と完全に一致するときだけ決まり、`state` を付ける。
  *
  * それ以外の要求には、何も削除せずに、新しい確認の Cookie を付けた `confirmation` を返す。
  * 確認の Cookie には、確認画面の `csrf_token` と一致する必要のあるシークレットと、同じリダイレクト先を入れる。
  * `POST /logout/approve` は承認のあとにこのリダイレクト先を使う。
+ * 登録されていない `post_logout_redirect_uri` で確認画面に回したときは、リダイレクト先が空なので、承認のあとは完了画面になる。
  *
  * GET と POST はパラメータの読み取り元が違うだけなので、この関数を共有する。
- * パラメータと `Cookie` ヘッダーの値は `input` から、設定、セッションのストア、ヒントを検証する鍵は依存（`deps`）から受け取る。
+ * パラメータと `Cookie` ヘッダーの値は `input` から、設定、セッションのストア、クライアントの登録、ヒントを検証する鍵、機能に渡す依存は依存（`deps`）から受け取る。
  * `input` に同じ名前のパラメータが複数あるときは、最初の値を使う（`parseEndSessionRequest()`）。
  * ヒントを検証する鍵の集合を取得できなかったときは、確認画面に回さずにエラーをそのまま投げる。
  *
  * @spec RP-Initiated Logout 1.0 §2
  * @spec RP-Initiated Logout 1.0 §3
+ * @spec RP-Initiated Logout 1.0 §4
```

ステップの meta には、`calls` を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（ステップの meta）"
   label: 'id_token_hint を検証し、確認の要否を決める',
   spec: 'RP-Initiated Logout 1.0 §2 / §3',
   function: 'processEndSessionRequest',
+  calls: ['clientResolver.findClient', 'browserSessionStore.get'],
   consumes: ['input'],
```

`calls` は、ステップのソースが関数の呼び出しとして示さない、依存のリゾルバーやストアのメソッドを挙げる欄です（`endpoints/step.ts` の `StepMeta`）。
計画では、meta の `spec` にも、JSDoc に足した `@spec RP-Initiated Logout 1.0 §4` と同じ節を足すとしていましたが、`spec` は `'RP-Initiated Logout 1.0 §2 / §3'` のままです。

### すぐにログアウトする経路は、セッションを終える共通の関数を呼ぶ

すぐにログアウトする経路は、ストアのセッションを直接消す代わりに、base の `session-end.ts` の `endBrowserSession()` を呼ぶようになりました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（すぐにログアウトする部分）"
   // 現在のセッションのエンドユーザーを示す有効なヒントがあるので、すぐにログアウトする（RP-Initiated Logout 1.0 §2）。
   // ストアのセッションを削除し、同時に Cookie も期限切れにする。
-  if (sessionId) {
-    await browserSessionStore.delete(sessionId);
-  }
-  const cookies = [buildClearedSessionCookie()];
+  // 終えたセッションは機能に渡し、機能が返した Cookie とフロントチャネルのログアウトの URI を結果に入れる。
+  const ended = await endBrowserSession(deps, sessionId);
+  const cookies = [buildClearedSessionCookie(), ...ended.cookies];
   if (redirectTo !== null) {
-    return { kind: 'redirect', location: redirectTo, cookies };
+    return { kind: 'redirect', location: redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
   }
-  return { kind: 'completed', cookies };
+  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
```

`endBrowserSession()` は、セッションのエンドユーザーとログインしたクライアントを読んでからセッションを削除し、有効にした機能に終えたセッションを渡します。
機能に渡す依存（`features/feature.ts` の `SessionEndedDependencies`）が `outboundFetch` を含むので、このステップの依存の型にも `outboundFetch` を足しました。
この変更は、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページが決めたもので、確認画面に回す条件とは関わりません。
確認画面に回したリクエストは、この部分に来ないので、承認されるまでセッションは消えません。

### 承認の後は、確認の Cookie のリダイレクト先が空なので完了画面になる

承認の POST を受ける `approveLogout()` は、リダイレクト先として、確認の Cookie に入れた値だけを見ます。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts（approveLogout の抜粋）"
  const ended = await endBrowserSession(deps, parseSessionId(input.cookie));
  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie(), ...ended.cookies];
  if (confirmation.redirectTo !== null) {
    return { kind: 'redirect', location: confirmation.redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
  }
  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
```

登録されていない値の経路では、Cookie のリダイレクト先が空なので、`confirmation.redirectTo` は `null` で、`completed`（完了画面）が返ります。
そのため、この方針では、`approveLogout()` がリダイレクト先を決めるところを変えていません。
セッションを `endBrowserSession()` で終えるように変えたのは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページです。
`frontchannel-logout` の機能を有効にした OP で、セッションにログインしたクライアントがフロントチャネルのログアウトの URI を持っていれば、完了画面の文言に、その URI を開く iframe を足した画面が出ます。
その画面は、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) のページが決めています。

### テストを、確認画面に回す経路に合わせる

`apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts` では、これまでのテスト「should show the completed screen instead of redirecting to an unregistered URI」を、次の 2 つに書き換えました。

- 「should ask for confirmation without a redirect and keep the session for %s」：登録されていない値と、登録された値にクエリを足した値の 2 つで、`confirmation` を返し、確認の Cookie のリダイレクト先が `null` で、セッションが残ることを確かめます。
- 「should ask for confirmation without a redirect when the client of the hint is not registered」：ヒントのクライアントが登録されていないときも、同じになることを確かめます。

テストのクライアントは、これまでの設定ではなく、`registerClient()` で `postLogoutRedirectUris` を持たせて登録します。
動的クライアント登録のクライアントの `registrationMetadata` から読むテスト（「should redirect to a post_logout_redirect_uri of the registration metadata of a dynamically registered client」）も足しました。

計画では、Hono の `page.test.tsx` に、登録されていない値を送った GET に確認画面が返り、承認すると完了画面が返ることを確かめるテストを足すとしていましたが、足していません。
承認の後に `approveLogout()` が `completed` を返すことは、`approve-logout.test.ts` の「should delete the session and clear both cookies」が、リダイレクト先が `null` の確認の Cookie で確かめています。
Next.js の雛形の同じステップには、テストがありません。
地図の変更メモ `apps/map/changes/logout-profiles.md` の、Next.js の `processEndSessionRequest` の節に、Hono の同じ内容のファイルのテストが確かめていると書きました。

### コメントとドキュメントを、確認画面へ入る道に合わせる

確認画面に入る経路を書いたコメントとドキュメントのうち、次を直しました。

- `features/rp-initiated-logout/endpoints/logout/outcome.ts` の先頭のコメントに、ヒントが正しくても、登録されていない値なら確認する段落を足しました。
- `packages/experimental/src/rp-initiated-logout/redirect.ts` の `resolvePostLogoutRedirect()` の JSDoc で、`registeredUris` の説明を「生成されたコードは、クライアントのメタデータから取り出して渡す。」に直しました。
- ライブラリのドキュメント `docs/library-document/src/content/docs/experimental/rp-initiated-logout.md` の判定規則に 6 番目の規則を足し、エラー処理の表とトラブルシューティングを直しました。「設定」の節は、前の実装方針が、クライアントのメタデータに登録する説明に書き直しました。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome.ts（先頭のコメントに足した段落）"
 * A request whose hint is valid but whose post_logout_redirect_uri is not one
 * the client registered (an added query included) is confirmed too: the OP
 * does not redirect to it (§3), and gives the End-User the chance to log out
 * of the OP all the same (§4), ending on the completed screen.
```

```diff lang="md" title="docs/library-document/src/content/docs/experimental/rp-initiated-logout.md（判定規則、エラー処理の表、トラブルシューティング）"
+6. **リダイレクトできない戻り先**：送られた `post_logout_redirect_uri` が登録値と一致しない（未登録の URI、登録値にクエリを足した URI など）ときは、現在のセッションの End-User を指す有効なヒントがあっても確認画面を出します。承認するとログアウトして完了画面を出し、その URI へはリダイレクトしません（§3 は登録していない URI へのリダイレクトを禁じ、§4 はエラーを出すか、ログアウトするかを尋ねるかを OP に任せています）
@@
-| 即時ログアウトで URI 不一致・未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
+| `post_logout_redirect_uri` が登録値と不一致 | `200 OK` 確認画面。承認すると完了画面（`state` はどこにも出ません） |
+| 即時ログアウトで `post_logout_redirect_uri` 未指定 | `200 OK` 完了画面 |
@@
-- **登録した URI に戻らず完了画面が出る**：`rpInitiatedLogoutConfig.postLogoutRedirectUris` の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
+- **登録した URI に戻らず確認画面が出る**：クライアントの `postLogoutRedirectUris`（`POST /register` で登録したクライアントは `post_logout_redirect_uris`）の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
```

計画で直すとしたもののうち、次はまだ直していません。
どれも、登録されていない値で確認画面に回る経路を書いていないか、その経路と合わない文です。

- `features/rp-initiated-logout/views.tsx` の、確認画面の JSDoc とその上のコメント：この画面に来る経路の一覧（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない）に、登録されていない `post_logout_redirect_uri` を足していません。Next.js の `(rp-initiated-logout)/logout/screens.ts` の同じ JSDoc も同じです。
- `packages/experimental/src/rp-initiated-logout/redirect.ts` の `resolvePostLogoutRedirect()` の JSDoc：`null` のときに「呼び出し側はリダイレクトせずに完了画面を表示する」と書いた文が残っています。
- `packages/experimental/src/rp-initiated-logout/decision.ts`：`LogoutDecision` の `requiresConfirmation` の説明（「false: 即時ログアウト」）と、`decideLogoutFlow()` の JSDoc（「false（すぐにログアウトする）」）に、生成コードが `post_logout_redirect_uri` を見て確認画面に回すことがあると書き足していません。
- ライブラリのドキュメントの、冒頭の段落と判定規則の 3 番目：即時ログアウトの条件に、`post_logout_redirect_uri` が送られていないか登録された値と一致することを足していません。この経路は、6 番目の規則に書きました。
- 上の「確認の要否を決める部分」の `if` の中のコメント（`先にエンドユーザーに確認する（RP-Initiated Logout 1.0 §2 の MUST）。`）：計画では、ヒントが無いか、いまのセッションのエンドユーザーを示さないときに限る書き方に直すとしていました。登録されていない値で確認画面に回す理由は、その上に足したコメントに書いています。

地図の変更メモ `apps/map/changes/logout-profiles.md` には、Hono と Next.js の `processEndSessionRequest` の節を書きました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/)：上の「送られた値でリダイレクト先が決まらなければ、確認画面へ回す」の `requiresConfirmation` の条件から出てきた検討です。仕様は、その値へリダイレクトしないことを決めていますが、代わりにエラーの画面を出すか、ログアウトしてよいかを尋ねるか、尋ねずにログアウトするかは OP に任せています。4 つの案を比べ、2026-12-15 に会話で問い 2 として尋ねました。確認画面を出し、承認されたらログアウトして完了画面を出す案 A が選ばれ、その形で実装しました。

登録された値をクライアントのどこから読むかも、このページのコードの形を決めますが、このページのケースにはしていません。
値の置き場所は、動的クライアント登録やフロントチャネル・バックチャネルの URI と一緒に、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めたからです（2026-12-15 に問い 3 で案 A が選ばれました）。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足し、実装した。
