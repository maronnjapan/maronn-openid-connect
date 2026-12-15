---
title: "ID Token に sid を入れる"
description: ブラウザのセッション ID の SHA-256 から sid を作る関数を共有の session.ts に足し、ログアウトの機能のどれかを有効にした OP で、ID Token を署名する 3 か所がその値を入れる計画。
status: proposed
focus: [idtoken]
---

## このページを読む目的

3 つの機能が共通して使う土台のうち、ID Token の `sid` をどう作り、どこで入れるかを、コードで確かめるためのページです。
`sid` は、OP のブラウザのセッションを RP に示す値で、logout token やフロントチャネルの iframe の URI にも同じ値が入ります。
そのため、ID Token を署名するどの場所でも、ログアウトの通知を送る場所でも、同じセッションから同じ値が出る必要があります。
読んだ後は、同じセッションにクライアントを記録する次のページ、[セッションにログインしたクライアントを記録する](../logged-in-clients/) へ進んでください。

## 判断してほしいこと

- `sid` を計算する関数 `sessionIdClaimOf()` を共有の `session.ts` に置き、ID Token を署名する 3 か所が、ペイロードを組み立てた後、署名の前に `sid` を足す形でよいか。core の `buildIdTokenPayload()` に `sid` を足す形は採っていません。
- 3 か所が、どれも `identifiesSessionsOf(features)` が `true` で、かつセッション ID が分かるときだけ `sid` を入れる形でよいか。

OP の振る舞いは、3 つのケースで決めます。

- どの ID Token に `sid` を入れるかは、[ID Token に sid を入れる](./sid-in-id-token/) で、仕様が決めていると見立てました。その読み方でよいかを確かめてください。CIBA とデバイス認可グラントの ID Token に `sid` を入れない計画も、このケースで確かめてください。この点は 2026-12-15 の問いに含めていません。
- `sid` の値の作り方は、[sid の作り方](./sid-derivation/) で決めました。2026-12-15 に会話で問い 4 として尋ね、人が、セッション ID の SHA-256 から作る案 A を選びました。
- `offline_access` の refresh token で出し直す ID Token に `sid` を入れるかは、[offline の refresh token で出す ID Token の sid](./offline-refresh-sid/) で決めました。問い 4 の後半として尋ね、人が、`sid` を入れない案 A を選びました。

後の 2 つのケースで、人に判断してほしいことは残っていません。

## いま見ているところ

図の「ID Token を発行する」の箱を扱います。
この箱は、OP の 2 か所にあります。
1 つは認可エンドポイントと同意の画面で、インプリシットフローとハイブリッドフローの ID Token を発行します。
もう 1 つはトークンエンドポイントで、認可コードと refresh token に対して ID Token を発行します。
ID Token に `sid` を入れることは、この対応で足します。

手前の「認可リクエストを受け、エンドユーザーを認証する」で、OP はブラウザのセッションを作るか、`session_id` の Cookie から読みます。
そのセッション ID は、いまも認可コードとオンラインの refresh token に引き継がれ、インプリシットフローとハイブリッドフローで ID Token を作る関数にも渡っています。
このページは、受け取ったセッション ID から `sid` を作って ID Token に入れます。

前のページ [登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) は、ログアウトのエンドポイントが、登録されていない `post_logout_redirect_uri` を受けたときに確認画面を出すことを決めました。
このページから、3 つの機能が共通して使う土台に入ります。
`sid` を入れるかどうかは、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `Feature` に足す `session.identifiesSessions` のフックと、それを読む `identifiesSessionsOf()` で切り替えます。

後には、次のページが続きます。

- 次のページ [セッションにログインしたクライアントを記録する](../logged-in-clients/) は、同じセッション ID をキーにして通知の宛先になるクライアントを記録し、通知を送る場面を決めます。
- ここで足す `sessionIdClaimOf()` は、ログアウトの側でも、`session_id` の Cookie から読んだセッション ID で呼ばれ、ID Token と同じ `sid` を作ります。設計では、[バックチャネルでログアウトを知らせる](../backchannel-logout/) が logout token の `sid` に、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) が iframe の URI の `sid` パラメータに入れます。
- [check_session_iframe と session_state を出す](../session-management/) は、OP のブラウザ状態の値を、同じセッション ID から作ります。問い 9 で出し直した案 A では、`sid` と同じ手順で前に付ける文字列だけを変えた別の値にし、前の形（いまの案 B）では、`sid` をそのまま使います。問い 9 の答えはまだですが、人がどの案を選んでも、このページの `sessionIdClaimOf()` は変わりません。

## 実装

まだ実装を終えていません。
以下は、実装の前に書いた計画です。
最初の手順の `sid` の作り方は、ケース [sid の作り方](./sid-derivation/) で、2026-12-15 に人が選んだ案 A のものです。
2 つ目の手順で、トークンエンドポイントが `offline_access` の refresh token の ID Token に `sid` を入れない条件は、ケース [offline の refresh token で出す ID Token の sid](./offline-refresh-sid/) で、同じ日に人が選んだ案 A のものです。

### sid を計算する関数を共有の session.ts に足す

`session.ts` は、Hono と Next.js（`apps/nextjs/src/app/_oidc-provider/session.ts`）が同じ内容で持つ共有の層のファイルです。
いまは、session resolver が読むリクエストの値の型（`SessionRequestInput`）を持っています。
ここに、セッション ID から `sid` を作る関数を足します。

```ts title="apps/hono/src/oidc-provider/session.ts（足す関数の計画）"
/**
 * ブラウザのセッションを RP に示す `sid` の値を返す。
 *
 * 値は、`sid:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字である。
 * セッション ID は `session_id` の Cookie の値そのもので、持っていればそのセッションとして SSO を受けられるので、ID Token やログアウトの通知にはそのまま入れない。
 * SHA-256 は一方向なので、`sid` からセッション ID は求められない。
 * 同じセッション ID からは同じ値が返るので、認可エンドポイント、トークンエンドポイント、ログアウトのエンドポイントのどこで呼んでも、ID Token と通知の `sid` が揃う。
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

Web Crypto の `crypto.subtle.digest()` は、Node.js、Cloudflare Workers、Next.js のどれでも使えます。
共有の層のファイルは Hono や Next.js を import できないので、標準の API だけで書きます。
`sid:` を前に付けるのは、ほかの用途で同じセッション ID の SHA-256 を計算しても、`sid` と同じ値にならないようにするためです。

同じ手順の関数は、kv と sql のストアにもあります（`db/kv/stores.ts` と `db/sql/stores.ts` の `hashKey()`）。
どちらも export されておらず、base は db の種類のファイルを `db/index.ts` 越しにしか import できないので、使い回さずに `session.ts` に書きます。
core の `sha256()` も同じ値を返しますが、`packages/core/src/index.ts` から export されていません。

採らなかった形は、core の `buildIdTokenPayload()` の入力に `sid` を足し、core の中で `sid` を入れる形です。
`claims` パラメータで `sid` を求められてもエンドユーザーのクレームから取らないように、core の `ID_TOKEN_OWN_CLAIMS` にも足せます。
その代わり、core が公開する API が変わるので、core の changeset と、生成するコードが求める core の版の下限を上げる変更が要ります。
3 つの機能は実験的な機能なので、変更を生成するコードの中に収めます。

### ID Token を署名する 3 か所で sid を入れる

ID Token を署名する場所のうち、ブラウザのセッション ID を受け取るのは 3 か所です。
どこでも、ペイロードを組み立てた後、署名の前に `sid` を足します。
その位置の後には、いまも、独自のクレームを足す場所を示すコメントがあります。
インプリシットフローとハイブリッドフローのペイロードには、スコープや `claims` パラメータで求められたエンドユーザーのクレームが入ることがあります。
`sid` はその後で足すので、同じ名前のクレームがあっても、`sid` の値が残ります。

1 つ目は、トークンエンドポイントのステップです。
認可コードと refresh token の、どちらのグラントの ID Token もここで発行します。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.ts（計画）"
+import { features } from '../../../features/enabled.js';
+import { identifiesSessionsOf } from '../../../features/feature.js';
+import { sessionIdClaimOf } from '../../../session.js';
@@ issueIdToken @@
+  // ログアウトの機能のどれかが有効なら、ブラウザのセッションを示す `sid` を入れる（Back-Channel Logout 1.0 §2.1、Front-Channel Logout 1.0 §3）。
+  // セッション ID を持つのは、認可コードと、オンラインのリフレッシュトークンである。
+  // `offline_access` のリフレッシュトークンはセッションに結び付かず、セッション ID を持たないので、`sid` を入れない。
+  if (identifiesSessionsOf(features) && validatedRequest.sessionId !== undefined) {
+    idTokenPayload.sid = await sessionIdClaimOf(validatedRequest.sessionId);
+  }
+
   // ID トークンに独自のクレームを加えるときは、署名する前のここでペイロードに加える（例: `idTokenPayload.tenant_id = await lookupTenant(subject);`）。
```

`validatedRequest.sessionId` は、core が組み立てる検証済みのリクエストのメンバーです。
認可コードのグラントでは、認可コードに保存したセッション ID が入ります。
refresh token のグラントでは、オンラインの refresh token に保存したセッション ID が入り、`offline_access` の refresh token では `undefined` です。
`offline_access` の refresh token がセッション ID を持たないのは、いまの `decide-refresh-token-issuance` ステップが、`offline_access` を持つグラントの refresh token をセッションに結び付けないからです。
ステップはもともと `validatedRequest` を受け取っているので、ステップの `meta` の `consumes` は変わりません。

2 つ目は、インプリシットフローの ID Token を作る関数です。
受け取る `session` の型に、`sessionId` を足します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/implicit-flow/tokens.ts（計画）"
+import { features } from '../enabled.js';
+import { identifiesSessionsOf } from '../feature.js';
+import { sessionIdClaimOf } from '../../session.js';
@@ ImplicitTokensInput @@
   /** The authenticated End-User. */
-  session: { subject: string; authTime: number };
+  session: { subject: string; authTime: number; sessionId?: string };
@@ issueImplicitTokens @@
+  // ログアウトの機能のどれかが有効なら、`issue-id-token` ステップと同じく `sid` を入れる。
+  if (identifiesSessionsOf(features) && session.sessionId !== undefined) {
+    idTokenPayload.sid = await sessionIdClaimOf(session.sessionId);
+  }
+
   // 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。
```

呼び出し側は変えません。
認可エンドポイントのハンドラ（`response-type.ts`）は core の `SessionInfo` を、同意の画面のステップ（`steps/issue-implicit-response.ts`）は `AuthSessionInfo` を渡していて、どちらも、いまも `sessionId` を持っています。
いまの型がそれを隠しているだけです。

3 つ目は、ハイブリッドフローの ID Token を署名する関数です。
`issueHybridTokens()` は、いまも `session.sessionId` を認可コードに入れていますが、ID Token を署名する `issueHybridIdToken()` には渡していません。
そこで、引数に `sessionId` を足して渡します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/hybrid-flow/tokens.ts（計画）"
+import { features } from '../enabled.js';
+import { identifiesSessionsOf } from '../feature.js';
+import { sessionIdClaimOf } from '../../session.js';
@@ issueHybridTokens @@
     : await issueHybridIdToken(deps, {
       idTokenSigningKey,
       code: authCodeData.code,
       accessToken,
       subject: session.subject,
       authTime: session.authTime,
+      sessionId: session.sessionId,
       responseParams,
@@ issueHybridIdToken @@
     authTime: number;
+    /** The OP session the sid of the ID Token identifies; undefined: no sid. */
+    sessionId: string | undefined;
     responseParams: AuthorizationResponseParams;
@@
+  // ログアウトの機能のどれかが有効なら、`issue-id-token` ステップと同じく `sid` を入れる。
+  // トークンエンドポイントがこの認可コードに対して発行する ID トークンにも、認可コードに入れた同じセッション ID から、同じ `sid` が入る。
+  if (identifiesSessionsOf(features) && sessionId !== undefined) {
+    idTokenPayload.sid = await sessionIdClaimOf(sessionId);
+  }
+
   // 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。
```

ハイブリッドフローでは、認可エンドポイントとトークンエンドポイントが、同じ認可コードについて 2 つの ID Token を発行します。
どちらの `sid` も同じセッション ID から計算するので、値が揃います。

`session.ts` と 3 か所のファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/` の下の同じ場所にも、同じ内容で置かれています。
共有の層のファイルは 2 つの木で同じでなければならないので（`.github/scripts/lint-provider-layers.mjs`）、Next.js にも同じ変更を入れます。
機能のファイルが `features/enabled.ts` を import する形は、`wag-draft-02/redemption.ts` や、動的クライアント登録の `validate-metadata.ts` にもあります。

3 か所が切り替えを読む形にしたのは、[CLI で選べるログアウトの機能を分ける](../cli-features/) が、`sid` とクライアントの記録の切り替えを `identifiesSessionsOf()` の一つにまとめたからです。
採らなかった形は、2 つあります。

- 機能を有効にしているかどうかによらず、いつも `sid` を入れる形です。ログアウトの機能を使わない OP の ID Token まで変わり、`sid` を読む相手のいない値が増えます。ライブラリのドキュメント（`docs/library-document/src/content/docs/experimental/rp-initiated-logout.md`）も、いまは `sid` クレームを発行しないと書いています。
- 3 か所のどれかの呼び出し側で `sid` を計算し、値を渡す形です。インプリシットフローとハイブリッドフローは、認可エンドポイントと同意の画面の 2 か所から呼ばれるので、計算する場所が増えます。

### どの ID Token に sid が入るか

ここまでの計画で `sid` が入る ID Token は、次のとおりです。
ログアウトの機能のどれも有効にしない OP では、どの ID Token にも入りません。

| ID Token を発行する場所 | セッション ID の出どころ | `sid` |
| --- | --- | --- |
| トークンエンドポイント（`authorization_code`） | 認可コードの `sessionId` | 入る |
| トークンエンドポイント（`refresh_token`、オンライン） | refresh token の `sessionId` | 入る |
| トークンエンドポイント（`refresh_token`、`offline_access`） | 無い | 入らない |
| インプリシットフロー（認可エンドポイント、同意の画面） | `SessionInfo` または `AuthSessionInfo` の `sessionId` | 入る |
| ハイブリッドフロー（認可エンドポイント、同意の画面） | 同上 | 入る |
| CIBA、デバイス認可グラント | 無い | 入らない |

利用者が `sessionResolver` を差し替え、`sessionId` を返さない実装にしたときは、その resolver から読んだセッションで発行する ID Token（SSO と `prompt=none`）に `sid` が入りません。
core の `SessionInfo` の説明は、`sessionId` を省いてよく、そのときはオンラインの refresh token を発行しないと書いています。
`sid` も、それと同じに扱います。
ログイン画面でログインした直後の ID Token には、ログインのステップが作ったセッション ID から `sid` が入ります。

ログアウトの機能を有効にしない OP にも、この分岐と `sessionIdClaimOf()` は生成されます。
そのときは `identifiesSessionsOf(features)` が `false` を返すので、ID Token は今と同じです。

### テストと変更メモ

テストは、Hono の側に、次のものを書く計画です。
Next.js の雛形は同じ内容のファイルを持ち、これらのファイルのテストを置いていないので、Hono のテストが両方の内容を確かめます。

- `apps/hono/src/oidc-provider/session.test.ts`（新しいファイル）：`sessionIdClaimOf()` の値を確かめます。中身は、ケース [sid の作り方](./sid-derivation/) の「確かめ方」に書きました。
- `apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts`：`identifiesSessions` を持つ機能を足した一覧で、認可コードとオンラインの refresh token の ID Token に `sid` が入り、`offline_access` の refresh token の ID Token には入らないことを確かめます。機能の一覧は、`cors-hook.test.ts` と同じく、`vi.mock` で `features/enabled.js` を差し替えます。
- `apps/hono/src/oidc-provider/features/implicit-flow/tokens.test.ts`、`features/hybrid-flow/tokens.test.ts`：同じ差し替えで、`sessionId` を持つセッションから作った ID Token に `sid` が入ることを確かめます。
- 上の 3 つのファイルで、`identifiesSessions` を持つ機能が無い一覧では、`sid` が入らないことも確かめます。

`identifiesSessionsOf()` そのもののテストは、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `features/feature.test.ts` に足します。
関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` に、`sessionIdClaimOf`、`issueIdToken`、`issueImplicitTokens`、`issueHybridTokens`、`issueHybridIdToken` の節として書きます。

## 検討事項

この方針の下にあるケースは 3 つです。
1 つ目でどの ID Token に `sid` を入れるかを確かめ、2 つ目で値の作り方を、3 つ目で `offline_access` の refresh token の扱いを決めます。

- [ID Token に sid を入れる](./sid-in-id-token/)：上の「ID Token を署名する 3 か所で sid を入れる」で、どの ID Token に `sid` を入れるかから出てきた検討です。discovery でセッションの対応を示す OP が ID Token に `sid` を入れることは、仕様が決めていると見立てました。根拠の条文は、そのケースに引きました。合意を待たずに実装し、記録は人の確認を待ちます。CIBA とデバイス認可グラントの ID Token を外す理由も、このケースに書きました。そこは仕様ではなくこの OP の作りによる判断なので、人に確かめてもらう点として残しています。
- [sid の作り方](./sid-derivation/)：上の `sessionIdClaimOf()` の中身から出てきた検討です。作り方に選ぶ余地が残ると見立てた理由は、そのケースの根拠に書きました。セッション ID の SHA-256 から作る案 A のほかに、乱数を保存する案、セッション ID をそのまま使う案、クライアントごとに値を変える案を比べました。2026-12-15 に会話で問い 4 として尋ね、人が案 A を選びました。
- [offline の refresh token で出す ID Token の sid](./offline-refresh-sid/)：上のトークンエンドポイントの条件 `validatedRequest.sessionId !== undefined` から出てきた検討です。`offline_access` の refresh token で出し直す ID Token に `sid` を入れない案 A のほかに、元のセッションの `sid` を保存して入れ続ける案と、ID Token を返さない案を比べました。問い 4 の後半として尋ね、人が案 A を選びました。

`sid` を計算する関数の置き場所と、3 か所が切り替えを読む形は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
