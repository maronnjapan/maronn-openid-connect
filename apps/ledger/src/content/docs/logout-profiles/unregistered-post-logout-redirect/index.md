---
title: "登録されていないリダイレクト先で確認画面を出す"
description: ログアウトのエンドポイントが、ヒントで確かめたクライアントのメタデータから登録された post_logout_redirect_uris を読み、送られた値が一致しないときは、ヒントが正しくてもすぐにはログアウトせずに確認画面を出すようにする計画。
status: proposed
focus: [redirectCheck, confirm]
---

## このページを読む目的

ログアウトのエンドポイントの `processEndSessionRequest()` を、どう変えるかをコードで確かめるためのページです。
変えるところは 2 つあります。
登録された `post_logout_redirect_uris` を読む場所を、いまの設定からクライアントのメタデータへ移すことと、送られた値が登録された値と一致しないときに、確認画面へ回すことです。
読んだ後は、このページの下のケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) で、選ばれた振る舞いと根拠の条文を確かめてください。

## 判断してほしいこと

- 確認画面に回す条件を、experimental の package の `decideLogoutFlow()` に足さず、`processEndSessionRequest()` の中で、`resolvePostLogoutRedirect()` の結果から決める形でよいか。
- 登録されていない値のときの確認画面を、ヒントが無いときと同じ結果（`LogoutOutcome` の `confirmation`）と同じ画面で出し、結果の種類も画面も足さない形でよいか。
- 登録された値を、ヒントで確かめたクライアントを `clientResolver.findClient()` で引いてから読む形でよいか。

このページの「実装」は、2 つのケースで選ばれた案 A の形で書いています。
どちらも 2026-12-15 に会話で尋ね、実装の前に合意しました。

- 登録されていない値が送られたときに OP が何をするかは、このページのケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) が決めました。問い 2 で、確認画面を出し、承認されたらログアウトして完了画面を出す案 A が選ばれました。
- 登録された値をクライアントのどこに置くかは、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) が決めました。問い 3 で、クライアントのメタデータ（`RegisteredClient`）に置く案 A が選ばれました。

どちらのケースにも、選ぶ判断は残っていません。
ただし、どちらのケースのページも、会話の問いに書いていなかった点を挙げ、合意したときの理解と合っているかを確かめるよう求めています。

## いま見ているところ

図の「post_logout_redirect_uri が登録されたものか」の分かれ道と、「ログアウトしてよいかをエンドユーザーに確かめる」の箱です。
分かれ道は、この対応で足します。
いまの OP は、`id_token_hint` がいまのセッションのエンドユーザーを示せば、送られた値が登録されていなくても、確かめずにセッションを終えます。
この方針を実装すると、登録されていない値が送られたリクエストは、「登録されていない」の矢印で確認の箱に進みます。
確認の箱（確認画面）そのものは変えず、そこへ入る道が一つ増えるだけです。

手前では、「id_token_hint がいまのセッションのエンドユーザーを示すか」の分かれ道が済んでいます。
この分かれ道は、いまの `decideLogoutFlow()` が決めていて、変えません。
ヒントがいまのセッションのエンドユーザーを示さないリクエストは、そこでもう確認の箱に進んでいるので、この方針の分かれ道には来ません。
前の実装方針 [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) は、`post_logout_redirect_uris` とログアウトの URI をクライアントのどこに置き、登録のときにどう確かめるかを決めています。
このページは、そのページが足す読み取りの関数 `postLogoutRedirectUrisOf()` で、登録された値を読みます。

後には「セッションを終える」が続きます。
セッションを終えるときに、そのセッションでログインしたクライアントへログアウトを知らせる処理は、確認画面で承認されたときも含めて、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページが決めます。
次のページ [ID Token に sid を入れる](../session-id/) からは、3 つの機能が共通して使う土台を作ります。

## 実装

まだ実装を終えていません。
以下は、実装の前に書いた計画です。
変えるのは、`rp-initiated-logout` の機能のステップ `processEndSessionRequest()` です。
承認のステップ `approveLogout()`、確認画面と完了画面に出す文言、ルート（Hono の `page.tsx`、Next.js の `route.ts`）は、この方針では変えません。
コメントとドキュメントは、最後の手順で直します。

Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts` は、いま、import の拡張子（`.js`）のほかは Hono のファイルと同じです。
下の変更を、同じように加えます。

### 登録された値を、ヒントで確かめたクライアントから読む

いまは、登録された値を、クライアントとは別の設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` から、クライアント ID をキーにして読んでいます。
これを、ヒントで確かめたクライアントのメタデータから読むように変えます。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（リダイレクト先を決める部分の計画）"
 export async function processEndSessionRequest(
-  deps: Pick<ProviderDependencies, 'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys'>,
+  deps: Pick<ProviderDependencies, 'config' | 'browserSessionStore' | 'clientResolver' | 'jwksProvider' | 'idTokenSigningKeys'>,
   input: EndSessionRequestInput,
 ): Promise<LogoutOutcome> {
@@
   // 検証できたクライアントが登録した URI と完全に一致するときだけ、`state` を付けてリダイレクト先にする（RP-Initiated Logout 1.0 §3）。
   // 確認画面の経路でも承認のあとに同じ結果を使うので、分岐より前に決める。
   // リダイレクトするかどうかはヒントと完全一致だけで決まり、どちらの経路でログアウトしたかには左右されない。
+  // 登録された URI は、ヒントで確かめたクライアントのメタデータから読む。
+  // 引けないクライアント（登録を消されたクライアントなど）は、何も登録していないものとして扱う。
+  const verifiedClient =
+    decision.verifiedClientId === null ? null : await deps.clientResolver.findClient(decision.verifiedClientId);
   const redirectTo = resolvePostLogoutRedirect({
     postLogoutRedirectUri: request.postLogoutRedirectUri,
     state: request.state,
     verifiedClientId: decision.verifiedClientId,
-    registeredUris:
-      decision.verifiedClientId === null
-        ? []
-        : rpInitiatedLogoutConfig.postLogoutRedirectUris[decision.verifiedClientId] ?? [],
+    registeredUris: verifiedClient === null ? [] : postLogoutRedirectUrisOf(verifiedClient),
   });
```

`findClient()` は、core の `ClientResolver` の契約のメソッドで、登録されたクライアントの情報を返し、登録されていなければ `null` を返します。
`postLogoutRedirectUrisOf()` は、前の実装方針が `features/rp-initiated-logout/client-metadata.ts` に足す関数です。
静的なクライアントなら `postLogoutRedirectUris` のメンバーを、動的クライアント登録のクライアントなら `registrationMetadata` の `post_logout_redirect_uris` を返します。
import の行では、`rpInitiatedLogoutConfig` の import を消し、この関数の import を足します。
`ProviderDependencies` は、いまも `clientResolver` を持っています。
Hono の `page.tsx` と Next.js の `route.ts` は、ステップに依存をまとめて渡しているので、依存の型に `clientResolver` を足しても、ルートは変わりません。

クライアントを引くのは、ヒントが正しいとき（`verifiedClientId` が `null` でないとき）だけにしました。
ヒントが正しくなければ、`resolvePostLogoutRedirect()` は登録された値を見ずに `null` を返すので、引いても使わないからです。

この部分の形は、ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で選ばれた案 A のものです。
そのケースは、値を `RegisteredClient` に置き、動的クライアント登録でも受け付け、いまの設定を消すと決めています。

### 登録されていない値が送られたら、確認画面へ回す

確認画面に回すかどうかは、いまは `decideLogoutFlow()` が返した `requiresConfirmation` だけで決めています。
これに、送られた値でリダイレクト先が決まらなかったか、という条件を足します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（確認の要否を決める部分の計画）"
-  if (decision.requiresConfirmation) {
-    // 先にエンドユーザーに確認する（RP-Initiated Logout 1.0 §2 の MUST）。
+  // 送られた `post_logout_redirect_uri` でリダイレクト先が決まらなかったときは、ヒントが正しくても、先にエンドユーザーに確認する（RP-Initiated Logout 1.0 §4）。
+  // リダイレクト先は `null` なので確認の Cookie にも入らず、承認のあとも、送られた値と登録された値のどちらへもリダイレクトしない（RP-Initiated Logout 1.0 §3）。
+  const unregisteredRedirect = request.postLogoutRedirectUri !== undefined && redirectTo === null;
+  if (decision.requiresConfirmation || unregisteredRedirect) {
+    // 先にエンドユーザーに確認する（ヒントが無いか、いまのセッションのエンドユーザーを示さないときは、RP-Initiated Logout 1.0 §2 の MUST）。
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

関数の JSDoc も、すぐにログアウトする条件に合わせて直します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（processEndSessionRequest の JSDoc の計画）"
- * `id_token_hint` が OP の鍵で検証でき（`client_id` が送られたときは、その値がヒントの `aud` に含まれ）、現在の OP のセッションのエンドユーザーを示すときは、すぐにログアウトする。
+ * `id_token_hint` が OP の鍵で検証でき（`client_id` が送られたときは、その値がヒントの `aud` に含まれ）、現在の OP のセッションのエンドユーザーを示し、`post_logout_redirect_uri` が送られていないか、送られた値でリダイレクト先が決まるときは、すぐにログアウトする。
@@
  * それ以外の要求には、何も削除せずに、新しい確認の Cookie を付けた `confirmation` を返す。
+ * 登録された値と一致しない `post_logout_redirect_uri` が送られた要求も、ヒントが正しいかによらず、ここに入る。
@@
  * @spec RP-Initiated Logout 1.0 §2
  * @spec RP-Initiated Logout 1.0 §3
+ * @spec RP-Initiated Logout 1.0 §4
```

ステップの meta の `spec`（いまは `'RP-Initiated Logout 1.0 §2 / §3'`）にも、JSDoc に足した `@spec` と同じ節を足します。

条件は、送られた値と登録された値を比べ直さず、`resolvePostLogoutRedirect()` の結果（`redirectTo`）から決めます。
リダイレクト先が決まらないことと、確認画面に回すことを、同じ一度の完全一致の判定で決めるためです。
送られた値が登録された値と一致しても、その値が相対 URI などで `URL` として解析できないときは、`resolvePostLogoutRedirect()` が `null` を返すので、確認画面に回ります。
ヒントが正しくないリクエストでも `redirectTo` は `null` になりますが、そのときは `requiresConfirmation` がもう `true` なので、結果は変わりません。

確認の Cookie には、いまと同じく `redirectTo` を入れます。
この経路では `redirectTo` が `null` なので、Cookie のリダイレクト先は空になります。

採らなかった形の一つは、条件を `decideLogoutFlow()` に足す形です。
`decideLogoutFlow()` が返す `verifiedClientId` がないと、登録された値を読めず、リダイレクト先も決まりません。
条件を `decideLogoutFlow()` に入れると、リダイレクト先を決めた後にもう一度呼ぶか、登録された値を引数で渡すことになり、`@maronn-openid-connect/experimental/rp-initiated-logout` が公開している関数の引数が変わります。
ステップに置けば、experimental の package の関数は、引数も戻り値も変えずに済みます。
experimental の package で直すのは、最後の手順で挙げる JSDoc だけです。

もう一つは、`LogoutOutcome` に、登録されていない値のための結果の種類（たとえば `unregistered_redirect`）を足す形です。
その形では、Hono の `page.tsx`、Next.js の `route.ts`、アプリが差し替えたビューが、新しい種類を扱うことになります。
確認画面の文言は、どの経路で来ても同じにしています（`views.tsx` のコメント。画面の違いからセッションの状態を推し量らせないため）。
同じ画面を出すなら、同じ `confirmation` を返せば足ります。

### 承認の後は、いまのコードのまま完了画面になる

承認の POST を受ける `approveLogout()` は、リダイレクト先として、確認の Cookie に入れた値だけを見ます。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts（approveLogout の抜粋。この方針では変えない）"
  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()];
  if (confirmation.redirectTo !== null) {
    return { kind: 'redirect', location: confirmation.redirectTo, cookies };
  }
  return { kind: 'completed', cookies };
```

登録されていない値の経路では、Cookie のリダイレクト先が空なので、`redirectTo` は `null` で、`completed`（完了画面）が返ります。
そのため、この方針では `approveLogout()` を変えません。
セッションを終えるときにログインしたクライアントへ知らせるために `approveLogout()` を変えるのは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページです。

### コメントとドキュメントを、確認画面へ入る道に合わせる

確認画面に入る経路を並べたコメントとドキュメントに、登録されていない値の経路を足します。

- `features/rp-initiated-logout/endpoints/logout/outcome.ts` の先頭のコメント：すぐにログアウトする条件に、`post_logout_redirect_uri` が送られていないか、登録された値と一致することを足します。
- `features/rp-initiated-logout/views.tsx` の、確認画面の JSDoc とコメント：この画面に来る経路の一覧に、登録されていない `post_logout_redirect_uri` を足します。文言は変えません。
- `packages/experimental/src/rp-initiated-logout/redirect.ts` の `resolvePostLogoutRedirect()` の JSDoc：`null` のときに「呼び出し側はリダイレクトせずに完了画面を表示する」と書いた文を、リダイレクトしないことだけを書く文に直します。`registeredUris` の説明の「生成されたコードは、設定から取り出して渡す」は、クライアントのメタデータから取り出して渡す、に直します。
- `packages/experimental/src/rp-initiated-logout/decision.ts` の、`LogoutDecision` の `requiresConfirmation` の説明（「false: 即時ログアウト」）と、`decideLogoutFlow()` の JSDoc（「false（すぐにログアウトする）」）：`false` でも、生成コードが `post_logout_redirect_uri` を見て確認画面に回すことがあると書き足します。
- ライブラリのドキュメント `docs/library-document/src/content/docs/experimental/rp-initiated-logout.md`：即時ログアウトの条件を書いた冒頭の段落、判定規則、エラー処理の表、トラブルシューティングを、次のように直します。

```diff lang="md" title="docs/library-document/src/content/docs/experimental/rp-initiated-logout.md（即時ログアウトの条件と、URI が一致しないときの応答を書いた部分の計画）"
-有効な `id_token_hint` が現在のセッションの End-User を指す場合だけ、この例のように即座にログアウトします。
-それ以外の要求（ヒントなし、検証に通らないヒント、別ユーザーのセッション）は、すべて確認画面に落ちます。
+有効な `id_token_hint` が現在のセッションの End-User を指し、`post_logout_redirect_uri` が未指定か登録値と完全一致する場合だけ、この例のように即座にログアウトします。
+それ以外の要求（ヒントなし、検証に通らないヒント、別ユーザーのセッション、登録値と一致しない `post_logout_redirect_uri`）は、すべて確認画面に落ちます。
@@
-3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致する場合のみ
+3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致し、`post_logout_redirect_uri` が未指定か登録値と完全一致する場合のみ
@@
-| 即時ログアウトで URI 不一致・未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
+| 有効なヒントで URI 不一致 | `200 OK` 確認画面（理由は表示しません）。承認後は完了画面で、リダイレクトしません |
+| 即時ログアウトで URI 未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
@@
-- **登録した URI に戻らず完了画面が出る**：`rpInitiatedLogoutConfig.postLogoutRedirectUris` の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
+- **有効なはずのヒントで確認画面が出て、承認しても登録した URI に戻らない**：クライアントに登録した `post_logout_redirect_uris` の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
```

ドキュメントの「設定」の節にある、登録された値を `rpInitiatedLogoutConfig` に書く説明は、前の実装方針が書き直します。
その節の最後の文は、何も登録していなければリダイレクトの要求が完了画面に落ちると書いていますが、この方針の後は、ヒントが有効でも確認画面に回ります。
書き直した節にこの文を残すなら、確認画面に回ると直します。
トラブルシューティングの項目も同じ設定の名前を書いていますが、この方針で症状が変わるので、設定の名前と一緒にここで書き直します。
地図の変更メモ `apps/map/changes/logout-profiles.md` には、`processEndSessionRequest` の節を一つ書きます。
`samples/` は手で直さず、CLI を作り直してから再生成します。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/)：上の「登録されていない値が送られたら、確認画面へ回す」の `unregisteredRedirect` の条件から出てきた検討です。仕様は、その値へリダイレクトしないことを決めていますが、代わりにエラーの画面を出すか、ログアウトしてよいかを尋ねるか、尋ねずにログアウトするかは OP に任せています。4 つの案を比べ、2026-12-15 に会話で問い 2 として尋ねました。確認画面を出し、承認されたらログアウトして完了画面を出す案 A が選ばれ、実装の前に合意しています。

登録された値をクライアントのどこから読むかも、このページのコードの形を決めますが、このページのケースにはしていません。
値の置き場所は、動的クライアント登録やフロントチャネル・バックチャネルの URI と一緒に、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めたからです（問い 3 で案 A が選ばれました）。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
