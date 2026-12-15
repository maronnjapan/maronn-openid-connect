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
読んだ後は、ブラウザのセッションから `sid` を作って ID Token に入れる方法を決める次のページ、[ID Token に sid を入れる](../session-id/) へ進んでください。

## 判断してほしいこと

- 確認画面に回す条件を、experimental の package の `decideLogoutFlow()` に足さず、`processEndSessionRequest()` の中で、`resolvePostLogoutRedirect()` の結果から決める形でよいか。
- 登録されていない値のときの確認画面を、ヒントが無いときと同じ結果（`LogoutOutcome` の `confirmation`）と同じ画面で出し、結果の種類も画面も足さない形でよいか。
- 登録された値を、ヒントで確かめたクライアントを `clientResolver.findClient()` で引いてから読む形でよいか。

登録されていない値が送られたときに、確認画面を出すか、エラーの画面を出すかは、ケース [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/) で選んでください。
2026-12-15 に会話で問い 2 として尋ね、答えはまだです。
登録された値をクライアントのどこに置くかは、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) が決めます（問い 3）。
このページの「実装」は、どちらのケースも推す案 A の形で書いています。

## いま見ているところ

図の「post_logout_redirect_uri が登録されたものか」の分かれ道と、「ログアウトしてよいかをエンドユーザーに確かめる」の箱です。
分かれ道は、この対応で足します。
いまの OP は、`id_token_hint` がいまのセッションのエンドユーザーを示せば、送られた値が登録されていなくても、確かめずにセッションを終えます。
この方針を実装すると、登録されていない値が送られたリクエストは、「登録されていない」の矢印で確認の箱に進みます。
確認の箱（確認画面）そのものは変えず、そこへ入る道が一つ増えるだけです。

手前では、「id_token_hint がいまのセッションのエンドユーザーを示すか」の分かれ道が済んでいます。
この分かれ道は、いまの `decideLogoutFlow()` が決めていて、変えません。
ヒントがいまのセッションのエンドユーザーを示さないリクエストは、そこでもう確認の箱に進んでいるので、この方針の分かれ道に来るのは、ヒントが正しいリクエストだけです。
登録された値の置き場所は、前のページが決めます。
そのページは、`post_logout_redirect_uris` とログアウトの URI をクライアントのどこに置き、登録のときにどう確かめるかを決めるページで、このページは、そこで足す読み取りの関数を使います：[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)

後には「セッションを終える」が続きます。
セッションを終えるときに、そのセッションでログインしたクライアントへログアウトを知らせる処理は、確認画面で承認されたときも含めて、[セッションにログインしたクライアントを記録する](../logged-in-clients/) のページが決めます。
次のページ [ID Token に sid を入れる](../session-id/) からは、3 つの機能が共通して使う土台を作ります。

## 実装

まだ実装していません。
以下は、実装の前の計画です。
変えるのは、`rp-initiated-logout` の機能のステップ `processEndSessionRequest()` です。
承認のステップ `approveLogout()`、確認画面と完了画面のビュー、ルート（Hono の `page.tsx`、Next.js の `route.ts`）は変えません。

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
import の行は、`rpInitiatedLogoutConfig` の代わりに、この関数を足します。
`ProviderDependencies` は、いまも `clientResolver` を持っています。
Hono の `page.tsx` と Next.js の `route.ts` は、ステップに依存をまとめて渡しているので、依存の型に `clientResolver` を足しても、ルートは変わりません。

クライアントを引くのは、ヒントが正しいとき（`verifiedClientId` が `null` でないとき）だけにしました。
ヒントが正しくなければ、`resolvePostLogoutRedirect()` は登録された値を見ずに `null` を返すので、引いても使わないからです。

この部分の形は、ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) の案 A のものです。
ほかの案が選ばれたら、そのケースで選んだ置き場所から読む形に変わります。
案 C（いまの設定に置き続ける）なら、この部分は変えません。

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

条件は、送られた値と登録された値を比べ直さず、`resolvePostLogoutRedirect()` の結果（`redirectTo`）から決めます。
リダイレクト先が決まらないことと、確認画面に回すことを、同じ一度の完全一致の判定で決めるためです。
登録された値が `URL` として解析できないときも、`resolvePostLogoutRedirect()` は `null` を返すので、確認画面に回ります。
ヒントが正しくないリクエストでも `redirectTo` は `null` になりますが、そのときは `requiresConfirmation` がもう `true` なので、結果は変わりません。

確認の Cookie には、いまと同じく `redirectTo` を入れます。
この経路では `redirectTo` が `null` なので、Cookie のリダイレクト先は空になります。

採らなかった形の一つは、条件を `decideLogoutFlow()` に足す形です。
`decideLogoutFlow()` が返す `verifiedClientId` がないと、登録された値を読めず、リダイレクト先も決まりません。
条件を `decideLogoutFlow()` に入れると、リダイレクト先を決めた後にもう一度呼ぶか、登録された値を引数で渡すことになり、`@maronn-openid-connect/experimental/rp-initiated-logout` が公開している関数の引数が変わります。
ステップに置けば、この方針で experimental の package を変えずに済みます。

もう一つは、`LogoutOutcome` に、登録されていない値のための結果の種類（たとえば `unregistered_redirect`）を足す形です。
その形では、Hono の `page.tsx`、Next.js の `route.ts`、アプリが差し替えたビューが、新しい種類を扱うことになります。
確認画面の文言は、どの経路で来ても同じにしています（`views.tsx` のコメント。画面の違いからセッションの状態を推し量らせないため）。
同じ画面を出すなら、同じ `confirmation` を返せば足ります。

### 承認の後は、いまのコードのまま完了画面になる

承認の POST を受ける `approveLogout()` は、確認の Cookie に入れたリダイレクト先だけを見ます。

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
- ライブラリのドキュメント `docs/library-document/src/content/docs/experimental/rp-initiated-logout.md`：判定規則とエラー処理の表を、次のように直します。

```diff lang="md" title="docs/library-document/src/content/docs/experimental/rp-initiated-logout.md（判定規則とエラー処理の表の計画）"
-3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致する場合のみ
+3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致し、`post_logout_redirect_uri` が未指定か登録値と完全一致する場合のみ
@@
-| 即時ログアウトで URI 不一致・未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
+| 有効なヒントで URI 不一致 | `200 OK` 確認画面（理由は表示しません）。承認後は完了画面で、リダイレクトしません |
+| 即時ログアウトで URI 未指定 | `200 OK` 完了画面（`state` はどこにも出ません） |
```

ドキュメントの、登録された値を `rpInitiatedLogoutConfig` に書く説明は、前の実装方針が直します。
地図の変更メモ `apps/map/changes/logout-profiles.md` には、`processEndSessionRequest` の節を一つ書きます。
`samples/` は手で直さず、CLI を作り直してから再生成します。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [登録されていない post_logout_redirect_uri が送られたとき](./confirm-unregistered-uri/)：上の「登録されていない値が送られたら、確認画面へ回す」の `unregisteredRedirect` の条件から出てきた検討です。仕様は、その値へリダイレクトしないことを決めていますが、代わりにエラーの画面を出すか、ログアウトしてよいかを尋ねるか、尋ねずにログアウトするかは OP に任せています。4 つの案を比べ、確認画面を出し、承認されたらログアウトして完了画面を出す案 A を推しています。2026-12-15 に会話で問い 2 として尋ね、答えはまだです。

登録された値をクライアントのどこから読むかも、このページのコードの形を決めますが、このページのケースにはしていません。
値の置き場所は、動的クライアント登録やフロントチャネル・バックチャネルの URI と一緒に、前の実装方針のケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めるからです。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
