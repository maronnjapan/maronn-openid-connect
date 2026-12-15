---
title: "CLI で選べるログアウトの機能を分ける"
description: Session Management、Front-Channel Logout、Back-Channel Logout を、rp-initiated-logout を前提にする 3 つの実験的な機能として CLI の registry と features/enabled.ts に足し、共通の部分を base に置いてフックでつなぎ、サンプルとドキュメントを合わせる計画。
status: implemented
focus: [ discovery, check, frontchannel, backchannel ]
---

## このページを読む目的

足す 3 つの仕様を、CLI でどの機能として選ばせるかと、そのために CLI と生成元のアプリのどこを変えるかを、コードで確かめるためのページです。
この対応のほかの実装方針のページは、ここで分けた機能の単位で書いています。
読んだ後は、ログアウトの URI をクライアントのどこに置くかを決める次のページ、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装します。
人の確認はまだなので、実装の形について次の点を確かめてください。

- 3 つの機能の registry の項目（実験的な機能にし、`rp-initiated-logout` を前提にし、その理由を `requiresReason` に書く）でよいか。
- 3 つの機能を、registry と `features/enabled.ts` で、`rp-initiated-logout` のすぐ後に並べる順でよいか。
- 3 つの機能が共通して使う部分（ID Token の `sid`、ログインしたクライアントの記録、通知を呼ぶ処理）を base に置き、機能は `Feature` の `session` フックで base に知らせる形でよいか。
- 生成するサンプルのうち、`samples/hono-cloudflare` だけに 3 つの機能を足す範囲でよいか。

機能をいくつに分けるかは、ケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) で決めました。
2026-12-15 に会話で問い 1 として尋ね、人が、3 つの機能に分けて `rp-initiated-logout` を前提にする案 A を選んだので、このページの「実装」は案 A の形で書いています。

`session-management` の機能だけは、問い 9 の答えを待っています。
問い 9 は、ケース [OP のブラウザ状態の置き場所](../session-management/browser-state-cookie/) で尋ねた問いで、その案には、Session Management を実装しない案 C もあります。
答えが出るまでは、`frontchannel-logout` と `backchannel-logout` の 2 つの機能と base の部分を実装し、`session-management` の registry の項目とディレクトリ、`Feature` の `session.authorizationResponse` は足しません。

## いま見ているところ

図の 4 つの箱は、足す機能のどれかを有効にしたときだけ、生成した OP に現れる部分です。
「ディスカバリ」は、有効にした機能の項目を、各機能の `discovery` から足します。
「check_session_iframe」は `session-management` の機能が、「iframe で開く」は `frontchannel-logout` の機能が、「logout token を POST する」は `backchannel-logout` の機能が受け持ちます。
機能を有効にしないと、その機能のディレクトリは生成されず、これらの箱も OP から無くなります。

このページは、この対応の最初の実装方針です。
手前で済んでいるのは、`packages/experimental` に置いた 3 つの純関数（logout token の claim、フロントチャネルのログアウトの URI、`session_state` の計算）と、OIDF Conformance Suite のログアウトの認定計画を走らせる準備です。
後には、ここで分けた機能の単位で、次のページが続きます。

- 次のページは、`frontchannel_logout_uri` と `backchannel_logout_uri` を、それぞれの機能がクライアントのどこに足し、登録のときにどう確かめるかを決めます：[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)
- 3 つの機能が共通して使う base の部分は、2 つのページが作ります。下の「共通の部分を base に置き、フックでつなぐ」の `session` フックを読むのは、この 2 つのページのコードです：[ID Token に sid を入れる](../session-id/)、[セッションにログインしたクライアントを記録する](../logged-in-clients/)
- 機能のディレクトリの中身は、機能ごとのページが決めます：[バックチャネルでログアウトを知らせる](../backchannel-logout/)、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)、[check_session_iframe と session_state を出す](../session-management/)
- ここで生成するサンプルの OP に、4 つの認定計画を走らせるページがあります：[ログアウトの認定計画を手元と CI で走らせる](../conformance/)

## 実装

まだ実装を終えていません。
以下は、実装の計画です。
機能を 3 つに分け、`rp-initiated-logout` を前提にする形は、ケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) で人が選んだ案 A のものです。
「判断してほしいこと」に書いたとおり、`session-management` の行とディレクトリは、問い 9 の答えを待ってから足します。
問い 9 で人が案 C を選んだら、registry、`features/enabled.ts`、サンプルの生成のコマンド、ドキュメント、テストには、`frontchannel-logout` と `backchannel-logout` の 2 つだけを足します。

### registry に 3 つの実験的な機能を足す

CLI が選べる機能は、`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` に、1 機能 1 行で並んでいます。
import の境界の lint が、この行を正規表現で読むので、1 行の形を崩さずに、`rp-initiated-logout` の行の後へ 3 行を足します。

```ts title="packages/cli/src/registry.ts（FEATURE_REGISTRY に足す行の計画）"
  { id: 'rp-initiated-logout', tier: 'experimental', requires: [], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'RP 起点のログアウト（RP-Initiated Logout 1.0、end_session_endpoint）' },
  { id: 'session-management', tier: 'experimental', requires: ['rp-initiated-logout'], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'セッション管理（Session Management 1.0、check_session_iframe と session_state）', requiresReason: 'the OP browser state the check_session_iframe compares changes on logout only when the end_session_endpoint of rp-initiated-logout ends the session, which is not generated when rp-initiated-logout is disabled' },
  { id: 'frontchannel-logout', tier: 'experimental', requires: ['rp-initiated-logout'], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'フロントチャネルのログアウト（Front-Channel Logout 1.0、frontchannel_logout_uri を iframe で開く）', requiresReason: 'the frontchannel_logout_uri of the clients is opened when the end_session_endpoint of rp-initiated-logout ends the session, which is not generated when rp-initiated-logout is disabled' },
  { id: 'backchannel-logout', tier: 'experimental', requires: ['rp-initiated-logout'], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'バックチャネルのログアウト（Back-Channel Logout 1.0、backchannel_logout_uri へ logout token を POST する）', requiresReason: 'the logout tokens are sent when the end_session_endpoint of rp-initiated-logout ends the session, which is not generated when rp-initiated-logout is disabled' },
```

同じファイルの、機能の一覧、機能の設定の型、名前の対応、既定値にも、3 つを足します。
既定値は、ほかの実験的な機能と同じく `false` です。

```diff lang="ts" title="packages/cli/src/registry.ts（一覧と既定値に足す行の計画）"
@@ EXPERIMENTAL_FEATURES @@
   'wag-draft-02',
   'rp-initiated-logout',
+  'session-management',
+  'frontchannel-logout',
+  'backchannel-logout',
 ] as const;
@@ OidcFeatureConfig @@
   rpInitiatedLogout: boolean;
+  sessionManagement: boolean;
+  frontchannelLogout: boolean;
+  backchannelLogout: boolean;
   dynamicClientRegistration: boolean;
@@ EXPERIMENTAL_FEATURE_KEYS @@
   'rp-initiated-logout': 'rpInitiatedLogout',
+  'session-management': 'sessionManagement',
+  'frontchannel-logout': 'frontchannelLogout',
+  'backchannel-logout': 'backchannelLogout',
 };
@@ DEFAULT_FEATURES @@
   rpInitiatedLogout: false,
+  sessionManagement: false,
+  frontchannelLogout: false,
+  backchannelLogout: false,
   dynamicClientRegistration: false,
```

設定の型の名前は、`featureKeyOf()` が機能の ID から作る名前（`session-management` なら `sessionManagement`）に合わせます。
`EXPERIMENTAL_FEATURES` と `OidcFeatureConfig` の JSDoc にも、3 つの機能の説明を足します。
`rpInitiatedLogout` の説明は、いま、送られた `post_logout_redirect_uri` を `rpInitiatedLogoutConfig.postLogoutRedirectUris` と照らすと書いています。
登録されたリダイレクト先をどこに置くかは、ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めました。
2026-12-15 に問い 3 として尋ね、人が、クライアントのメタデータ（`RegisteredClient`）に置く案 A を選んだので、この説明も、クライアントの `post_logout_redirect_uris` と照らすと直します。

項目の値は、次の理由で選びました。

- `tier` は `experimental` にします。3 つの機能は、`@maronn-openid-connect/experimental` に置いた純関数を使うからです。registry の説明は、実験的な機能を、その package を使う機能としています。`packages: EXPERIMENTAL` にすると、生成の最後に表示される依存のインストールのコマンドに、その package が一度だけ入ります（`packages/cli/src/index.ts` の `featurePackagesOf()`）。
- `requires` は `['rp-initiated-logout']` にします。この OP で、エンドユーザーがログアウトを選んでセッションが消されるのは、`rp-initiated-logout` の logout エンドポイントだけだからです。理由はケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) の「根拠」に書きました。`requires` を満たさない組み合わせは、`assertFeatureDependencies()` が `Feature "session-management" requires the rp-initiated-logout feature: ...` のエラーで止めます。`--flow` の文書を読む `normalizeFeatures()` も、同じ関数で止めます。
- `requiresReason` は、`jwt-introspection-response` の項目と同じく、前提の機能を有効にしないと何が生成されないかを書きます。
- `frameworks` と `runtimes` は、すべてにします。3 つの純関数は、Web 標準の API（Web Crypto、`URL`、`URLSearchParams`、`TextEncoder`）だけを使い、ほかの package を import しないので、edge でも動きます。RP への POST は、設計では `fetch` で送ります。
- 並べる位置は、`rp-initiated-logout` のすぐ後にします。前提にする機能より後に並べるのは、`hybrid-flow`（`implicit-flow` の後）と同じです。

`requires` の JSDoc は、いま「The features the code of this one imports」と書いています。
3 つの機能のコードが `rp-initiated-logout` のコードを import するかは、実装で決まります。
import しないときは、この JSDoc に、前提の機能が無いと働かない機能も挙げると書き足します。

採らなかった形の一つは、拡張機能（extension）にする形です。
registry の説明は、拡張機能を、コードがすべて生成コードにあるか、専用の package にある機能としています。
3 つの機能は実験的な package の純関数を使い、前提の `rp-initiated-logout` も実験的な機能なので、拡張機能にはしません。

### 生成元のアプリの features/enabled.ts に並べる

生成元のアプリは、機能の一覧を `features/enabled.ts` に持ちます。
CLI の `renderEnabledFeatures()` は、このファイルの import の行と配列の行のうち、有効にしなかった機能の行を消します。
そのため、行の形（`import { 名前 } from './<機能>/feature.js';` と、配列の `  名前,`）を変えずに、registry と同じ位置へ足します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/enabled.ts（計画）"
 import { rpInitiatedLogout } from './rp-initiated-logout/feature.js';
+import { sessionManagement } from './session-management/feature.js';
+import { frontchannelLogout } from './frontchannel-logout/feature.js';
+import { backchannelLogout } from './backchannel-logout/feature.js';
 import { dynamicClientRegistration } from './dynamic-client-registration/feature.js';
@@
   rpInitiatedLogout,
+  sessionManagement,
+  frontchannelLogout,
+  backchannelLogout,
   dynamicClientRegistration,
```

Next.js の `apps/nextjs/src/app/_oidc-provider/features/enabled.ts` にも、拡張子の無い import（`'./session-management/feature'`）で同じ行を足します。
生成元のアプリは、すべての機能を並べているので、アプリ自身では 3 つの機能が有効になります。

機能のディレクトリは、`features/session-management/`、`features/frontchannel-logout/`、`features/backchannel-logout/`（Next.js は `_oidc-provider/features/<機能>/`）に作ります。
Next.js の `session-management` は、check_session_iframe のルートを、ルートグループ `(session-management)/` に置きます。
ディレクトリの中身は、機能ごとのページで示します。

### 共通の部分を base に置き、フックでつなぐ

機能に属さないコード（base）は、機能のディレクトリを import できません。
import の境界の lint（`.github/scripts/lint-import-boundaries.mjs`）が、base から機能のディレクトリへの import を止めます。
一方で、ID Token の `sid` と、セッションにログインしたクライアントの記録は、3 つの機能のどれもが使います。
そこで、この 2 つは base に置き、機能は、base が読むフックで、自分が何を必要とするかを知らせます。

`Feature` に、`session` のフックを足します。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（Feature に足すフックの計画）"
  readonly session?: {
    /**
     * true: the provider puts sid into its ID Tokens and records the clients
     * a browser session logged into.
     */
    readonly identifiesSessions?: boolean;
    /** The parameters and cookies a successful authorization response adds. */
    readonly authorizationResponse?: (input: {
      clientId: string;
      redirectUri: string;
      sessionId: string;
    }) => Promise<{ parameters?: Record<string, string>; cookies?: string[] }>;
    /** Called after the logout endpoint deleted a browser session. */
    readonly ended?: (
      deps: ProviderDependencies,
      input: { sessionId: string; subject: string; clientIds: readonly string[] },
    ) => Promise<{ cookies?: string[]; frontchannelLogoutUris?: string[] }>;
  };
```

3 つの機能は、どれも `identifiesSessions` を `true` にします。
base は、そのフックを次の関数で読みます。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（フックを読む関数の計画）"
/**
 * 機能のどれかがブラウザのセッションを RP に示すなら true を返す。
 *
 * `true` のとき、OP は ID Token に `sid` を入れ、セッションにログインしたクライアントを記録する。
 * `session-management`、`frontchannel-logout`、`backchannel-logout` の機能が `session.identifiesSessions` を `true` にする。
 */
export function identifiesSessionsOf(features: readonly Feature[]): boolean {
  return features.some((feature) => feature.session?.identifiesSessions === true);
}
```

Next.js の `apps/nextjs/src/app/_oidc-provider/features/feature.ts` にも、同じフックと関数を置きます。
ほかの 2 つのメンバーと、それを読む関数は、次のページのコードが使います。

- `authorizationResponse` は、`session-management` だけが持ち、認可レスポンスに `session_state` を足し、ブラウザ状態の Cookie を付けます。[check_session_iframe と session_state を出す](../session-management/) が、この中身を決めます。ほかの 2 つの機能は使わないので、問い 9 の答えが出るまでは `Feature` に足さず、人が案 C を選んだら足しません。
- `ended` は、logout エンドポイントがセッションを消した後に呼ばれます。`frontchannel-logout` は iframe で開く URI を返し、`backchannel-logout` は logout token を送ります。`session-management` はブラウザ状態の Cookie を書き換える `Set-Cookie` を返します。消すか、新しい値で上書きするかは、問い 9 の答えで決まります。`ended` に渡す `deps` を `ProviderDependencies` のどの値に絞るかと、logout エンドポイントがどう呼ぶかは、[セッションにログインしたクライアントを記録する](../logged-in-clients/) で決めます。

フックで読む形にしたのは、`discoveryOf()` や `responseTypesOf()` と同じく、base が機能の一覧（`features/enabled.ts`）だけを読めば済むからです。
3 つのどれも有効にしない OP では、`identifiesSessionsOf(features)` が `false` になり、`sid` も、クライアントの記録も作られません。

採らなかった形は、次の 3 つです。

- 共通の部分を、3 つの機能のどれか（たとえば `backchannel-logout`）に置き、ほかの 2 つにその機能を前提にさせる形です。Session Management だけを使いたい利用者の OP にも、RP への送信のコードが生成されます。
- 共通の部分を 4 つ目の機能にし、3 つの機能にその機能を前提にさせる形です。前提の機能は自動では有効にならないので、利用者は、単独では働かない機能をもう一つ `--enable` で名指すことになります。
- フックではなく、パイプラインの owner block（`// [step-id] (feature: <id>) ...`）で機能の処理を呼ぶ形です。owner block は、パイプラインのファイル（`pipeline.ts`、Next.js では `route.ts` も）にだけ置けます。セッションを消すのは、logout エンドポイントの 2 つのステップ（`process-end-session-request.ts` の、確認なしでログアウトする道と、`approve-logout.ts`）の中です。認可レスポンスを組み立てる場所も、認可エンドポイント、同意、インプリシットフロー、ハイブリッドフローにまたがります。owner block にすると、ステップの中で呼ぶ処理をパイプラインへ出し、その場所ごとにブロックを置くことになります。

ログインしたクライアントの記録をどのストアに持つかは、ケース [ログインしたクライアントの記録の置き場所](../logged-in-clients/client-record-store/) で決めました。
2026-12-15 に問い 5 として尋ね、人が、base のストアの契約（`BrowserSessionStorage`）に記録のメソッドを足す案 A を選びました。
この案では、3 つの機能を有効にしない OP のストアにも、そのメソッドが要ります。

### 生成するサンプルとドキュメントを合わせる

OIDF Conformance Suite の OP は、既定で `samples/hono-cloudflare` から起動されます（`tests/conformance/scripts/run-op.sh` の `CONFORMANCE_SAMPLE_APP`）。
そこで、このサンプルの生成のコマンドに、3 つの `--enable` を足します。
下の差分は 3 つを足した形で、`--enable session-management` は、問い 9 の答えを待ってから足します。
サンプルは手で直さず、CLI をビルドしてから `pnpm --filter "./samples/*" run generate` で生成し直します。

```diff lang="json" title="samples/hono-cloudflare/package.json（generate の計画）"
-    "generate": "maronn-oidc generate hono --enable par --enable dpop --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
+    "generate": "maronn-oidc generate hono --enable par --enable dpop --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable session-management --enable frontchannel-logout --enable backchannel-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
```

ほかの 3 つのサンプル（`express-flyio`、`fastify-flyio`、`nextjs-vercel`）は、いま `rp-initiated-logout` を有効にしていないので、3 つの機能も足しません。

ドキュメントは、次のように直します。

- `docs/library-document/src/content/docs/experimental/` に、3 つの機能のページを足します。`rp-initiated-logout.md` には、3 つの機能を一緒に有効にできることと、ほかの実装方針で変わる振る舞いを書き足します。
- `packages/cli/README.md` で Next.js のルートグループを並べた段落に、`(session-management)` を足します。
- `.changeset/` に、`@maronn-openid-connect/cli` と `@maronn-openid-connect/experimental` の changeset を足します。

### テストを足す

CLI のテストは、次のファイルに足し、今ある期待値を直します。

- `packages/cli/src/__tests__/features.test.ts`：`EXPERIMENTAL_FEATURES` の並び、既定で無効なこと、`--enable` で有効になること、`rp-initiated-logout` を有効にしないときのエラーを確かめます。
- `packages/cli/src/__tests__/cli.test.ts`：知らない機能のエラーが並べる実験的な機能の一覧を直し、3 つの機能を有効にしたときと、しないときに生成されるファイルを確かめます。
- `packages/cli/src/__tests__/flow-catalog.test.ts`：すべての機能を有効にした設定（`ALL_FEATURES`）に 3 つの機能を足し、`session-management` が足す check_session_iframe のエンドポイントが、フロー文書のエンドポイントの一覧に入ることを確かめます。

`identifiesSessionsOf()` のテストは、Hono と Next.js の `features/feature.test.ts` に足し、機能が `identifiesSessions` を持たない一覧で `false` を、持つ機能が一つでもある一覧で `true` を返すことを確かめます。

## 検討事項

この方針の下にあるケースは 1 つです。

- [ログアウトのプロファイルごとに機能を分ける](./feature-split/)：上の「registry に 3 つの実験的な機能を足す」で、`FEATURE_REGISTRY` に何行を足し、どの機能を前提にするかから出てきた検討です。3 つの仕様は、どれも、ほかのログアウトの仕様と別に使っても組み合わせて使ってもよいと書いているので、分け方には選ぶ余地があります。記録では 4 つの案を比べました。2026-12-15 に会話で問い 1 として尋ね、人が、3 つの機能に分けて `rp-initiated-logout` を前提にする案 A を選びました。

registry に並べる順、共通の部分を base に置いてフックでつなぐ形、サンプルとドキュメントの範囲は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
