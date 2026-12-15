---
title: "登録されていないリダイレクト先で確認画面を出す"
description: ログアウトのエンドポイントが、ヒントで確かめたクライアントのメタデータから登録された post_logout_redirect_uris を読み、送られた値でリダイレクト先が決まらないときは、ヒントが現在のセッションのエンドユーザーを示していても、すぐにはログアウトせずに確認画面を出すようにした実装。
status: implemented
focus: [ redirectCheck, confirm ]
prs: [320]
---

## このページを読む目的

ログアウトのエンドポイントの `processEndSessionRequest()` を、どう変えたかをコードで確かめるためのページです。
変えたところは 2 つあります。
登録された `post_logout_redirect_uris` を読む場所を、これまでの設定からクライアントのメタデータへ移したことと、送られた値でリダイレクト先が決まらないときに、確認画面へ回すようにしたことです。
読んだ後は、このページの下のケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) で、選ばれた振る舞いと根拠の条文を確かめてください。

## 判断してほしいこと

実装を終え、記録は人の確認を待っています。
次の点を確かめてください。

- 確認画面に回す条件を、`decideLogoutFlow()`（`features/rp-initiated-logout/decision.ts`）に足さず、`processEndSessionRequest()` の中で、`resolvePostLogoutRedirect()` の結果から決めた形でよいか。
- 登録されていない値のときの確認画面を、ヒントが無いときと同じ結果（`LogoutOutcome` の `confirmation`）と同じ画面で出し、結果の種類も画面も足さなかった形でよいか。
- クライアントを `clientResolver.findClient()` で引くのを、`post_logout_redirect_uri` が送られ、ヒントのクライアントが決まったときだけにした形でよいか。計画では、ヒントのクライアントが決まれば、値が送られていなくても引く形でした。

計画で直すとしたコメントとドキュメントのうち、実装のときに直していなかったものと、計画で足すとした `page.test.tsx` のテストは、実装の後に直し、足しました。
直したコメントとドキュメントは「実装」の各手順に、足したテストは「テストを、確認画面に回す経路に合わせる」の手順に書きました。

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
次のページ [ID Token に sid を入れる](../session-id/) からは、ログアウトの機能が使う土台を作ります。

## 実装

変えたのは、`rp-initiated-logout` の機能のステップ `processEndSessionRequest()` です。
承認のステップ `approveLogout()` がリダイレクト先を決めるところ、確認画面と完了画面に出す文言、ルートがステップを呼ぶところ（Hono の `page.tsx`、Next.js の `route.ts`）は、この方針では変えていません。
確認画面の JSDoc と、ルートのファイルのコメントは、確認画面に入る道が増えたことに合わせて、最後の手順で直しました。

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
-    // 先にエンドユーザーに確認する（RP-Initiated Logout 1.0 §2 の MUST）。
+    // 先にエンドユーザーに確認する。
+    // ヒントが無いか、現在のセッションのエンドユーザーを示さないときは、RP-Initiated Logout 1.0 §2 の MUST である。
+    // 送られた `post_logout_redirect_uri` がリダイレクト先にならないときは、§3（その値へリダイレクトしない）と §4（ログアウトするかを尋ねてよい）による。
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

`if` の中のコメントは、これまで、確認画面に回す理由を、ヒントについての仕様の定め一つだけで書いていました。
登録されていない値で確認画面に回すのは、その定めではなく、リダイレクトしない代わりに何をするかを仕様が OP に任せたところで、ケースが選んだ振る舞いです。
そこで、計画どおり、2 つの理由を分けて書くように直しました。
どちらの条文も、このページのケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) の「根拠」に引いています。

計画では、足す条件を `unregisteredRedirect` という変数にして `if` に並べる形でした。
実装では、2 つの条件を合わせた `requiresConfirmation` という変数にしました。
振る舞いは同じです。

採らなかった形の一つは、条件を `decideLogoutFlow()` に足す形です。
`decideLogoutFlow()` が返す `verifiedClientId` がないと、登録された値を読めず、リダイレクト先も決まりません。
条件を `decideLogoutFlow()` に入れると、リダイレクト先を決めた後にもう一度呼ぶか、登録された値を引数で渡すことになり、`decideLogoutFlow()` の引数が変わります。
この形を比べた時点では、`decideLogoutFlow()` は `@maronn-openid-connect/experimental/rp-initiated-logout` が公開する関数でした。
ステップに置いたので、`decideLogoutFlow()` と `resolvePostLogoutRedirect()` は、引数も戻り値も変えていません。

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

ステップの meta には、`calls` を足し、`spec` に、JSDoc に足した `@spec RP-Initiated Logout 1.0 §4` と同じ節を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（ステップの meta）"
   label: 'id_token_hint を検証し、確認の要否を決める',
-  spec: 'RP-Initiated Logout 1.0 §2 / §3',
+  spec: 'RP-Initiated Logout 1.0 §2 / §3 / §4',
   function: 'processEndSessionRequest',
+  calls: ['clientResolver.findClient', 'browserSessionStore.get'],
   consumes: ['input'],
```

`calls` は、ステップのソースが関数の呼び出しとして示さない、依存のリゾルバーやストアのメソッドを挙げる欄です（`endpoints/step.ts` の `StepMeta`）。
`spec` の節は、計画で足すとしていたもので、実装の後に足しました。

### すぐにログアウトする経路は、セッションを終える共通の関数を呼ぶ

すぐにログアウトする経路は、ストアのセッションを直接消す代わりに、base の `session-end.ts` の `endBrowserSession()` を呼ぶようになりました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（すぐにログアウトする部分）"
-  // 現在のセッションのエンドユーザーを示す有効なヒントがあるので、すぐにログアウトする（RP-Initiated Logout 1.0 §2）。
+  // 現在のセッションのエンドユーザーを示す有効なヒントがあり、`post_logout_redirect_uri` が送られていないか、リダイレクト先になるので、すぐにログアウトする（RP-Initiated Logout 1.0 §2）。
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

先頭のコメントには、すぐにログアウトする条件として、`post_logout_redirect_uri` が送られていないか、リダイレクト先になることを足しました。
上の確認画面に回す条件を足したので、この部分に来るのは、その条件も満たすリクエストだけになったからです。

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

計画したとおり、Hono の `page.test.tsx` にも、ログアウトのエンドポイントを通して確かめるテスト「should ask for confirmation for %s and show the logged-out page after the approval, never redirecting to it」を足しました。
登録されていない値と、登録された値にクエリを足した値の 2 つで、次のことを確かめます。

- いまのセッションのエンドユーザーを示すヒントを付けた GET に、`/logout/approve` へ POST するフォームの確認画面が返ること。
- 確認画面を返した時点では、セッションが残っていること。
- 確認画面の `csrf_token` と確認の Cookie で承認すると、`Location` の無い 200 の応答で完了画面（`Logged out`）が返り、画面に RP のホストが出ず、セッションが消えること。

ステップのテストだけでは、ルートが確認の Cookie を付け、承認の POST がその Cookie のリダイレクト先を読むところまでは通りません。
このテストは、そのつながりも確かめます。
承認の後に `approveLogout()` が `completed` を返すことは、`approve-logout.test.ts` の「should delete the session and clear both cookies」も、リダイレクト先が `null` の確認の Cookie で確かめています。

Next.js の雛形の同じステップには、テストがありません。
Next.js には、ログアウトのルートを通して確かめるテストもありません（`(rp-initiated-logout)/logout/` のテストは、結果を応答に変える `respond()` を確かめる `screens.test.ts` だけです）。
地図の変更メモ `apps/map/changes/logout-profiles.md` の、Next.js の `processEndSessionRequest` の節に、Hono の同じ内容のファイルのテストが確かめていると書きました。

### コメントとドキュメントを、確認画面へ入る道に合わせる

確認画面に入る経路を書いたコメントとドキュメントを、登録されていない値で確認画面に回る経路に合わせて直しました。
計画で直すとしたもののうち、確認の要否を決める部分の `if` の中のコメントと、ステップの meta の `spec` は、上の手順で示しました。
ほかに直したところを、次の 4 つに分けて示します。
この手順のうち、`outcome.ts` の段落、`resolvePostLogoutRedirect()` の `registeredUris` の説明、ライブラリのドキュメントの規則 6・エラー処理の表・トラブルシューティングは、実装のときに直しました。
残りは、実装の後に直しました。

1 つ目は、ログアウトのエンドポイントのファイルの先頭のコメントです。
`outcome.ts` の先頭のコメントに、ヒントが現在のセッションのエンドユーザーを示していても、登録されていない値なら確認する段落を足しました。
Next.js の `outcome.ts` は Hono と同じ内容で、同じ段落を `(rp-initiated-logout)/logout/route.ts` の先頭のコメントにも足しました。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome.ts（先頭のコメントに足した段落）"
 * A request whose hint is valid but whose post_logout_redirect_uri is not one
 * the client registered (an added query included) is confirmed too: the OP
 * does not redirect to it (§3), and gives the End-User the chance to log out
 * of the OP all the same (§4), ending on the completed screen.
```

同じファイルの `LogoutOutcome` の `confirmation` の説明も、確認する理由を、ヒントの場合と、登録されていない値の場合に分けて書きました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome.ts（LogoutOutcome の confirmation）"
-  /** §2 MUST: ask first. cookies pairs the HttpOnly secret with the form's csrf_token. */
+  /**
+   * Ask first: §2 MUST when no hint shows the current End-User; §3 and §4 when
+   * the post_logout_redirect_uri sent is not one the client registered.
+   * cookies pairs the HttpOnly secret with the form's csrf_token.
+   */
   | { kind: 'confirmation'; csrfToken: string; cookies: string[] }
```

`outcome.ts` と Next.js の `route.ts` の先頭のコメントは、確認なしのログアウトのリンクが DoS の手段になることの根拠に、RP-Initiated Logout 1.0 の IANA Considerations の節の番号を書いていました。
仕様の写し（`apps/ledger/specs/openid-connect-rpinitiated-1_0.txt`）で、そのことを書いているのは、Security Considerations の §6 の次の文です。

> Logout requests without a valid "id_token_hint" value are a potential
> means of denial of service; therefore, OPs should obtain explicit
> confirmation from the End-User before acting upon them.
>
> — OIDC RP-Initiated Logout 1.0 §6

そこで、§6 に直しました。
`decision.ts` の先頭のコメントと、ライブラリのドキュメントの冒頭の段落も、同じく §6 に直しました。

2 つ目は、確認画面とログアウトのエンドポイントの JSDoc です。
確認画面の JSDoc とその上のコメントは、この画面に来る経路の一覧に、登録されていない `post_logout_redirect_uri` を足し、その経路では承認の後に完了画面を出すと書きました。

```diff lang="tsx" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/views.tsx（確認画面の JSDoc とその上のコメント）"
-// RP-Initiated Logout 1.0 §2: the wording is fixed for every path into this
-// screen (no hint, an invalid or expired hint, another user's session, no
-// session at all), so the page cannot be used as an oracle for session state
-// or for why the hint failed.
+// RP-Initiated Logout 1.0 §2 and §4: the wording is fixed for every path into
+// this screen (no hint, an invalid or expired hint, another user's session, no
+// session at all, a post_logout_redirect_uri the client did not register), so
+// the page cannot be used as an oracle for session state or for why the
+// request was not logged out at once.
 /**
  * ログアウトの確認画面を描画する。
  *
  * OP からログアウトするかを尋ねる決まった文言と、`csrf_token` を `/logout/approve` へ POST するログアウトのボタンを表示する。
- * 文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない）でこの画面に来ても同じである。
+ * 文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない、送られた `post_logout_redirect_uri` をクライアントが登録していない）でこの画面に来ても同じである。
+ * 登録していない `post_logout_redirect_uri` の経路では、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出し（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）、承認の後はリダイレクトせずに完了画面を出す。
  *
  * @spec RP-Initiated Logout 1.0 §2
+ * @spec RP-Initiated Logout 1.0 §4
  */
```

確認画面を返す関数（Hono の `page.tsx` の `renderLogoutConfirmationPage()`、Next.js の `screens.ts` の `confirmationScreen()`）の JSDoc は、有効なヒントが無いときに出す画面だとだけ書いていました。
これに、送られた値をクライアントが登録していないときも、この画面を出すと書き足しました。

```diff lang="tsx" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx（renderLogoutConfirmationPage の JSDoc）"
- * 有効な `id_token_hint` がないときに出す画面で、確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
+ * 現在のセッションのエンドユーザーを示す有効な `id_token_hint` がないときに出す画面で、そのときの確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
+ * 送られた `post_logout_redirect_uri` をクライアントが登録していないときは、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出す（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）。
+ * この経路では、承認の後はリダイレクトせずに完了画面を出す。
```

ログアウトのエンドポイントの定義（Hono と Next.js の `endpoint.ts`）の JSDoc も、すぐにログアウトする条件に、`post_logout_redirect_uri` の条件を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/endpoint.ts（JSDoc）"
- * `id_token_hint` が現在のセッションのエンドユーザーを示すときはすぐにログアウトし、そうでなければ先に確認画面でエンドユーザーに確かめる。
+ * `id_token_hint` が現在のセッションのエンドユーザーを示し、`post_logout_redirect_uri` が送られていないか登録された値と一致するときはすぐにログアウトし、そうでなければ先に確認画面でエンドユーザーに確かめる。
```

3 つ目は、`resolvePostLogoutRedirect()` と `decideLogoutFlow()` の JSDoc です。
JSDoc を直した時点では、2 つの関数は `packages/experimental/src/rp-initiated-logout/` の `redirect.ts` と `decision.ts` にありました。
その後、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) で人が選んだ案 A に合わせて、関数の本体と JSDoc を変えずに、`features/rp-initiated-logout/` の同じ名前のファイルへ移しました。
下の 2 つの差分は、移す前のファイルに加えた差分で、`+` の行は、移した先のいまのファイルにあります。
`resolvePostLogoutRedirect()` は、`null` を返したときに呼び出し側が完了画面を出すとだけ書いていました。
生成コードは、値が送られたのに `null` が返ったときは、先に確認画面を出すので、そのことを書き足しました。
`registeredUris` の説明も、生成コードが設定ではなくクライアントのメタデータから渡すと直しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect.ts（resolvePostLogoutRedirect の JSDoc）"
- * 次のどれかに当てはまるときは `null` を返し、呼び出し側はリダイレクトせずに完了画面を表示する。
+ * 次のどれかに当てはまるときは `null` を返す。
  * - `verifiedClientId` が `null`（ヒントがないか無効）のとき。
  * - `postLogoutRedirectUri` が指定されていないとき。
  * - `postLogoutRedirectUri` が `registeredUris` のどれとも一致しないとき。
  * - 一致した登録値が相対 URI などで、`URL` として解析できないとき。
  *
+ * `null` のとき、呼び出し側はリダイレクトせず、ログアウトした後に完了画面を表示する。
+ * 生成されたコードは、`postLogoutRedirectUri` が指定されたのに `null` が返ったときは、`decideLogoutFlow()` の `requiresConfirmation` が `false` でも、先に確認画面を出す。
+ * エンドユーザーが承認したら、ログアウトして完了画面を表示する（RP-Initiated Logout 1.0 §4 は、リダイレクトしない代わりに、ログアウトするかを尋ねることを OP に任せている）。
+ *
@@
  * @param options.registeredUris `verifiedClientId` のクライアントに登録された `post_logout_redirect_uris`。
- *   生成されたコードは、設定から取り出して渡す。
+ *   生成されたコードは、クライアントのメタデータから取り出して渡す。
```

`decideLogoutFlow()` は、`requiresConfirmation` が `false` のときを、すぐにログアウトすると書いていました。
この関数は `post_logout_redirect_uri` を見ないので、`false` は、ヒントの条件からは確認を省けるという意味に直しました。
`LogoutDecision` の説明も、生成コードがこの型と `resolvePostLogoutRedirect()` の結果を見て分岐すると直しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/decision.ts（LogoutDecision と decideLogoutFlow の JSDoc）"
-/** `decideLogoutFlow` の判定結果。生成コードのルートはこの型だけを見て分岐する。 */
+/**
+ * `decideLogoutFlow` の判定結果。
+ * 生成コードは、この型と `resolvePostLogoutRedirect()` の結果を見て分岐する。
+ */
 export interface LogoutDecision {
-  /** true: 確認画面を出す（§2 MUST）。false: 即時ログアウト。 */
+  /**
+   * true: 確認画面を出す（§2 MUST）。
+   * false: ヒントの条件からは確認を省ける。
+   * 生成コードは、送られた `post_logout_redirect_uri` でリダイレクト先が決まらない（`resolvePostLogoutRedirect()` が `null` を返す）ときは、false でも確認画面を出す（§4）。
+   */
   requiresConfirmation: boolean;
@@
- * `requiresConfirmation` を false（すぐにログアウトする）にするのは、ヒントが有効で、現在のブラウザのセッションがあり、ヒントの `sub` がセッションのサブジェクトと一致するときだけである。
+ * `requiresConfirmation` を false（ヒントの条件からは確認を省ける）にするのは、ヒントが有効で、現在のブラウザのセッションがあり、ヒントの `sub` がセッションのサブジェクトと一致するときだけである。
  * それ以外はすべて true（確認画面を出す）にする。
+ * この関数は `post_logout_redirect_uri` を見ない。
+ * 生成コードは、false のときも、送られた `post_logout_redirect_uri` でリダイレクト先が決まらなければ（`resolvePostLogoutRedirect()` が `null` を返せば）、確認画面を出す（RP-Initiated Logout 1.0 §4）。
```

2 つの関数の振る舞いは変えていません。
JSDoc を直した時点では、公開している関数の説明が変わったので、`.changeset/experimental-logout-profiles.md` に、説明だけを変えたと書きました。
関数を機能のディレクトリへ移した後は、この changeset は、`@maronn-openid-connect/experimental` の `/rp-initiated-logout` の公開を終えたことと、関数を移した先のファイルを書いています。
`decision.test.ts` のテストのコメントも、一致すれば確認を省ける（`requiresConfirmation` が false になる）という書き方に直しました。

4 つ目は、ライブラリのドキュメント `docs/library-document/src/content/docs/guides/rp-initiated-logout.md` です。
このページは、4 つの機能を拡張機能にしたときに、`experimental/` の下から `guides/` の下へ移しました。
判定規則に 6 番目の規則を足し、すぐにログアウトする条件（冒頭の段落と判定規則の 3 番目）に、`post_logout_redirect_uri` が送られていないか登録値と一致することを足しました。
有効なヒントで確認画面を省く設計判断の節には、規則 6 のときは省かないと書き足しました。
API の使い方の例も、生成コードのステップと同じく、確認の要否を `requiresConfirmation` で求めるようにしました。
エラー処理の表とトラブルシューティングも直しました。
「設定」の節は、前の実装方針が、クライアントのメタデータに登録する説明に書き直しました。

```diff lang="md" title="docs/library-document/src/content/docs/guides/rp-initiated-logout.md（冒頭の段落、判定規則、設計判断、API の例、エラー処理の表、トラブルシューティング）"
-有効な `id_token_hint` が現在のセッションの End-User を指す場合だけ、この例のように即座にログアウトします。
-それ以外の要求（ヒントなし、検証に通らないヒント、別ユーザーのセッション）は、すべて確認画面に落ちます。
-仕様が確認を要求する（§2 MUST）のは、確認なしのログアウトエンドポイントが「リンクを踏ませるだけで被害者のセッションを終了させる」DoS の道具になるためです（§7）。
+有効な `id_token_hint` が現在のセッションの End-User を指し、`post_logout_redirect_uri` を送らないか、送った値が登録値と一致する場合だけ、この例のように即座にログアウトします。
+それ以外の要求（ヒントなし、検証に通らないヒント、別ユーザーのセッション、登録値と一致しない `post_logout_redirect_uri`）は、すべて確認画面に落ちます。
+ヒントで End-User を確かめられない要求に仕様が確認を要求する（§2 MUST）のは、確認なしのログアウトエンドポイントが「リンクを踏ませるだけで被害者のセッションを終了させる」DoS の道具になるためです（§6）。
@@
-3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致する場合のみ
+3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致し、`post_logout_redirect_uri` が送られていないか登録値と完全一致する（規則 6）場合のみ
@@
+6. **リダイレクトできない戻り先**：送られた `post_logout_redirect_uri` が登録値と一致しない（未登録の URI、登録値にクエリを足した URI など）ときは、現在のセッションの End-User を指す有効なヒントがあっても確認画面を出します。承認するとログアウトして完了画面を出し、その URI へはリダイレクトしません（§3 は登録していない URI へのリダイレクトを禁じ、§4 はエラーを出すか、ログアウトするかを尋ねるかを OP に任せています）
@@
-この実装は、RP のログアウト操作が End-User 自身の操作であり、有効なヒントは RP がその End-User にトークンを発行された当人であることを示す、という判定で確認を省きます。
+この実装は、RP のログアウト操作が End-User 自身の操作であり、有効なヒントは RP がその End-User にトークンを発行された当人であることを示す、という判定で確認を省きます（`post_logout_redirect_uri` が登録値と一致しないときは、判定規則の 6 のとおり省きません）。
@@
   registeredUris: registered,
 });
+// 送られた post_logout_redirect_uri がリダイレクト先にならないときは、ヒントが有効でも確認画面を出す（判定規則の 6）
+const requiresConfirmation =
+  decision.requiresConfirmation || (request.postLogoutRedirectUri !== undefined && redirectTo === null);
@@
-| 即時ログアウトで URI 不一致・未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
+| `post_logout_redirect_uri` が登録値と不一致 | `200 OK` 確認画面。承認すると完了画面（`state` はどこにも出ません） |
+| 即時ログアウトで `post_logout_redirect_uri` 未指定 | `200 OK` 完了画面 |
@@
-- **登録した URI に戻らず完了画面が出る**：`rpInitiatedLogoutConfig.postLogoutRedirectUris` の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
+- **登録した URI に戻らず確認画面が出る**：クライアントの `postLogoutRedirectUris`（`POST /register` で登録したクライアントは `post_logout_redirect_uris`）の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
```

地図の変更メモ `apps/map/changes/logout-profiles.md` には、Hono と Next.js の `processEndSessionRequest` の節を書きました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/)：上の「送られた値でリダイレクト先が決まらなければ、確認画面へ回す」の `requiresConfirmation` の条件から出てきた検討です。仕様は、その値へリダイレクトしないことを決めていますが、代わりにエラーの画面を出すか、ログアウトしてよいかを尋ねるか、尋ねずにログアウトするかは OP に任せています。4 つの案を比べ、2026-12-15 に会話で問い 2 として尋ねました。確認画面を出し、承認されたらログアウトして完了画面を出す案 A が選ばれ、その形で実装しました。

登録された値をクライアントのどこから読むかも、このページのコードの形を決めますが、このページのケースにはしていません。
値の置き場所は、動的クライアント登録やフロントチャネル・バックチャネルの URI と一緒に、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めたからです（2026-12-15 に問い 3 で案 A が選ばれました）。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) の案 A に合わせて、`decideLogoutFlow()` と `resolvePostLogoutRedirect()` を `packages/experimental` から `features/rp-initiated-logout/` の `decision.ts` と `redirect.ts` へ移したので、差分の場所とドキュメントの場所を書き換えた。振る舞いは変えていない。
