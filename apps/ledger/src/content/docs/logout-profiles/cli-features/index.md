---
title: "CLI で選べるログアウトの機能を分ける"
description: Session Management、Front-Channel Logout、Back-Channel Logout を、rp-initiated-logout を前提にする 3 つの拡張機能として CLI の registry と features/enabled.ts に足し、rp-initiated-logout も含めた 4 つの機能の処理を各機能のディレクトリに置き、ID Token の sid とログインしたクライアントの記録を base に置いて、機能とは Feature の session フックでつなぎ、サンプルとドキュメントを合わせた実装。
status: implemented
focus: [ discovery, check, frontchannel, backchannel ]
prs: [ 320 ]
---

## このページを読む目的

足した 3 つの仕様を、CLI でどの機能として選ばせたかと、そのために CLI と生成元のアプリのどこを変えたかを、コードで確かめるためのページです。
この対応のほかの実装方針のページは、ここで分けた機能の単位で書いています。
`rp-initiated-logout` も含めた 4 つの機能の処理を、`packages/experimental` から各機能のディレクトリへ移したことも、このページで示します。
3 つの機能が base に何を求めるかを知らせる `Feature` の `session` フックも、このページで示します。
読んだ後は、ログアウトの URI をクライアントのどこに置いたかを書いた次のページ、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、実装した形について次の点を確かめてください。

- 3 つの機能の registry の項目で、`rp-initiated-logout` を前提にした理由を `requiresReason` に書いた形でよいか。拡張機能にして `packages` を空にすることは、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) で人が選びました。
- 4 つの機能の処理を各機能のディレクトリへ移したときの、ファイルの名前と分け方でよいか。移した先のファイルと、名前を変えたり分けたりした理由は、「実装」の「4 つの機能の処理を各機能のディレクトリへ移した」に書きました。
- 3 つの機能を、registry と `features/enabled.ts` で、`rp-initiated-logout` の後に `backchannel-logout`、`frontchannel-logout`、`session-management` の順に並べた形でよいか。計画では `session-management` を先に置くとしていましたが、実装した順に並べました。
- ID Token の `sid` とログインしたクライアントの記録を base に置き、機能は、base に何を求めるかを `Feature` の `session` フックの 3 つのメンバー（`identifiesSessions`、`authorizationResponse`、`ended`）で知らせる形でよいか。計画と違うのは次の 2 点です。
  - `session-management` は `identifiesSessions` を `true` にしません。計画では、3 つとも `true` にするとしていました。
  - `ended` に渡す依存を、`ProviderDependencies` のうち 4 つの値だけを持つ型（`SessionEndedDependencies`）に絞り、入力に、base が計算した `sid` を足しました。
- 生成するサンプルのうち、`samples/hono-cloudflare` だけに 3 つの機能を足した範囲でよいか。このサンプルの ID Token には `sid` が入るので、同じサンプルで走らせる FAPI 2.0 の認定計画では、検査の一つが WARNING を出します。それを、予期した WARNING として扱うようにしました。

計画した `packages/cli/src/__tests__/cli.test.ts` のテスト（3 つの機能を有効にしたときと、しないときに生成されるファイル）は、実装の後に足しました。
何を確かめるかは、「実装」の「テストを足した」に書きました。

計画と食い違っていた 2 つの JSDoc は、コミット c5dd1a6 で直しました。
`FeatureEntry` の `requires` と `assertFeatureDependencies()` は、前提の機能に、コードが import する機能のほか、その機能のエンドポイントから動く機能も挙げると書くようになりました。
`SessionEndedInput` の `clientIds` は、重複が無く、順が決まっていないと書くようになりました。

機能をいくつに分けるかは、ケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) で決めました。
2026-12-15 に会話で問い 1 として尋ね、人が、3 つの機能に分けて `rp-initiated-logout` を前提にする案 A を選んだので、案 A の形で実装しました。

実装した後の 2026-12-15 に、人が、この実装方針に気になる点を返しました。
ログアウトの機能を experimental にする意義が分からず、全部 apps の features に含めればよいのではないか、という点です。
処理を置く場所と既定で生成するかには選ぶ余地があったので、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) にして会話で尋ね、人が案 A を選びました。
案 A に合わせて、4 つの機能を `--enable` で選んだときだけ生成する拡張機能にし、処理を `packages/experimental` から各機能のディレクトリへ移しました。
直した形は、「実装」の「registry に 3 つの拡張機能を足した」と「4 つの機能の処理を各機能のディレクトリへ移した」にあります。

## いま見ているところ

図の 4 つの箱は、足した機能のどれかを有効にしたときだけ、生成した OP に現れる部分です。
「ディスカバリ」は、有効にした機能の項目を、各機能の `discovery` から足します。
「check_session_iframe」は `session-management` の機能が、「iframe で開く」は `frontchannel-logout` の機能が、「logout token を POST する」は `backchannel-logout` の機能が受け持ちます。
機能を有効にしないと、その機能のディレクトリは生成されず、これらの箱も OP から無くなります。

このページは、この対応の最初の実装方針です。
手前で済んでいるのは、3 つの仕様の純関数（logout token の claim、フロントチャネルのログアウトの URI、`session_state` の計算）と、OIDF Conformance Suite のログアウトの認定計画を走らせる準備です。
純関数は、はじめは `packages/experimental` の 3 つの入口に置き、後に、下の「4 つの機能の処理を各機能のディレクトリへ移した」で、各機能のディレクトリへ移しました。
後には、ここで分けた機能の単位で、次のページが続きます。

- 次のページは、`frontchannel_logout_uri` と `backchannel_logout_uri` を、それぞれの機能がクライアントのどこに足し、登録のときにどう確かめるかを決めます：[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/)
- 下の「共通の部分を base に置き、session フックでつないだ」で示すフックを読む base のコードは、3 つのページが示します。`identifiesSessions` を読んで ID Token に `sid` を入れるのは [ID Token に sid を入れる](../session-id/)、クライアントを記録して `ended` を呼ぶのは [セッションにログインしたクライアントを記録する](../logged-in-clients/)、`authorizationResponse` を呼ぶのは [check_session_iframe と session_state を出す](../session-management/) です。
- 機能のディレクトリの中身は、機能ごとのページが決めます：[バックチャネルでログアウトを知らせる](../backchannel-logout/)、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)、[check_session_iframe と session_state を出す](../session-management/)
- ここで生成するサンプルの OP に、4 つの認定計画を走らせるページがあります：[ログアウトの認定計画を手元と CI で走らせる](../conformance/)

## 実装

機能を 3 つに分け、`rp-initiated-logout` を前提にする形は、ケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) で人が選んだ案 A のものです。
`session-management` の機能は、計画の時点では、問い 9 の答えを待っていました。
問い 9 は、ケース [OP のブラウザ状態の置き場所](../session-management/browser-state-cookie/) で尋ねた問いです。
2026-12-15 に人が案 A（OP のブラウザ状態を、スクリプトから読める Cookie に置く案）を選んだので、`session-management` も、ほかの 2 つと同じ形で足しました。

### registry に 3 つの拡張機能を足した

CLI が選べる機能は、`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` に、1 機能 1 行で並んでいます。
import の境界の lint が、この行を正規表現で読むので、1 行の形を崩さずに、`rp-initiated-logout` の行の後へ 3 行を足しました。
`rp-initiated-logout` の行も、実験的な機能から拡張機能に変えました。

```diff lang="ts" title="packages/cli/src/registry.ts（FEATURE_REGISTRY）"
-  { id: 'rp-initiated-logout', tier: 'experimental', requires: [], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'RP 起点のログアウト（RP-Initiated Logout 1.0、end_session_endpoint）' },
+  { id: 'rp-initiated-logout', tier: 'extension', requires: [], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'RP 起点のログアウト（RP-Initiated Logout 1.0、end_session_endpoint）' },
+  { id: 'backchannel-logout', tier: 'extension', requires: ['rp-initiated-logout'], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'バックチャネルのログアウト（Back-Channel Logout 1.0）: end_session_endpoint がブラウザのセッションを終えると、そのセッションでログインしたクライアントの backchannel_logout_uri へログアウトトークンを POST する。ID トークンに sid を入れ、POST /register でも backchannel_logout_uri を登録できる', requiresReason: 'the Logout Tokens are sent when the end session endpoint of rp-initiated-logout ends a browser session, and that endpoint is not generated when rp-initiated-logout is disabled' },
+  { id: 'frontchannel-logout', tier: 'extension', requires: ['rp-initiated-logout'], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'フロントチャネルのログアウト（Front-Channel Logout 1.0）: end_session_endpoint がブラウザのセッションを終えると、そのセッションでログインしたクライアントの frontchannel_logout_uri を、iss と sid を付けて、ログアウトの画面の見えない iframe で開く。ID トークンに sid を入れ、POST /register でも frontchannel_logout_uri を登録できる', requiresReason: 'the logout URIs are opened by the page of the end session endpoint of rp-initiated-logout when it ends a browser session, and that endpoint is not generated when rp-initiated-logout is disabled' },
+  { id: 'session-management', tier: 'extension', requires: ['rp-initiated-logout'], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'セッション管理（Session Management 1.0）: ブラウザのセッションの成功の認可レスポンスに session_state を付け、RP が埋め込む check_session_iframe（GET /session/check）で、ブラウザ状態の Cookie からセッションが変わったかを答える。end_session_endpoint がセッションを終えると、ブラウザ状態の Cookie を上書きする', requiresReason: 'the browser state the check_session_iframe compares changes when the end session endpoint of rp-initiated-logout ends a browser session, and that endpoint is not generated when rp-initiated-logout is disabled' },
   { id: 'dynamic-client-registration', tier: 'extension', requires: [], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: '動的クライアント登録（RFC 7591）' },
```

同じファイルの、機能の一覧、機能の設定の型、名前の対応、既定値にも、3 つを足しました。
`rp-initiated-logout` は、実験的な機能の一覧と名前の対応から、拡張機能の一覧と名前の対応へ移しました。
1 行に並べていた `EXTENSION_FEATURES` は、長くなったので 1 機能 1 行に並べ直しました。
既定値は、ほかの拡張機能と同じく `false` です。

```diff lang="ts" title="packages/cli/src/registry.ts（一覧、設定の型、名前の対応、既定値）"
@@ EXPERIMENTAL_FEATURES @@
   'wag-draft-02',
-  'rp-initiated-logout',
 ] as const;
@@ EXTENSION_FEATURES @@
-export const EXTENSION_FEATURES = ['google-login', 'dpop', 'mtls', 'par', 'jarm', 'ciba', 'jwt-introspection-response', 'dynamic-client-registration'] as const;
+export const EXTENSION_FEATURES = [
+  'google-login',
+  'dpop',
+  'mtls',
+  'par',
+  'jarm',
+  'ciba',
+  'jwt-introspection-response',
+  'dynamic-client-registration',
+  'rp-initiated-logout',
+  'backchannel-logout',
+  'frontchannel-logout',
+  'session-management',
+] as const;
@@ OidcFeatureConfig @@
   rpInitiatedLogout: boolean;
+  backchannelLogout: boolean;
+  frontchannelLogout: boolean;
+  sessionManagement: boolean;
   dynamicClientRegistration: boolean;
@@ EXPERIMENTAL_FEATURE_KEYS @@
   'wag-draft-02': 'wagDraft02',
-  'rp-initiated-logout': 'rpInitiatedLogout',
 };
@@ EXTENSION_FEATURE_KEYS @@
   'dynamic-client-registration': 'dynamicClientRegistration',
+  'rp-initiated-logout': 'rpInitiatedLogout',
+  'backchannel-logout': 'backchannelLogout',
+  'frontchannel-logout': 'frontchannelLogout',
+  'session-management': 'sessionManagement',
   'google-login': 'googleLogin',
@@ DEFAULT_FEATURES @@
   rpInitiatedLogout: false,
+  backchannelLogout: false,
+  frontchannelLogout: false,
+  sessionManagement: false,
   dynamicClientRegistration: false,
```

設定の型の名前は、`featureKeyOf()` が機能の ID から作る名前（`session-management` なら `sessionManagement`）に合わせました。
`EXTENSION_FEATURES` と `OidcFeatureConfig` の JSDoc にも、3 つの機能が生成するものと、有効にしたときの OP の振る舞いを足しました。
`rp-initiated-logout` の説明は、`EXPERIMENTAL_FEATURES` の JSDoc から `EXTENSION_FEATURES` の JSDoc へ移しました。
`OidcFeatureConfig` の `rpInitiatedLogout` の説明は、送られた `post_logout_redirect_uri` を `rpInitiatedLogoutConfig.postLogoutRedirectUris` と照らすと書いていたので、クライアントのメタデータ `post_logout_redirect_uris` と照らすと直しました。
同じ説明が、段を experimental と書き、処理を `@maronn-openid-connect/experimental/rp-initiated-logout` から使うと書いていたので、段を extension に直し、パッケージを名指す部分を消しました。
登録されたリダイレクト先をクライアントのメタデータに置くことは、ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/) で決めました。
2026-12-15 に問い 3 として尋ね、人が、クライアントのメタデータ（`RegisteredClient`）に置く案 A を選びました。

項目の値は、次の理由で選びました。

- `tier` は `extension` に、`packages` は `[]` にしました。ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) で人が選んだ案 A の形です。registry の説明（`FeatureTier` の JSDoc）は、拡張機能を、実験的でない、選んで足す機能で、コードがすべて生成コードにあるか、専用の package にある機能としています。4 つの機能の処理は、下の「4 つの機能の処理を各機能のディレクトリへ移した」のとおり、すべて生成コードにあります。`packages` が空なので、生成の最後に表示される依存のインストールのコマンドに、`@maronn-openid-connect/experimental` は入りません（`packages/cli/src/index.ts` の `featurePackagesOf()` が、有効な機能の package を重複なく並べます）。拡張機能も、実験的な機能と同じく、既定では生成されず、`--enable` で名指したときだけ生成されます。はじめは `tier: 'experimental'`、`packages: EXPERIMENTAL` で実装し、純関数を `@maronn-openid-connect/experimental` に置いていました。
- `requires` は `['rp-initiated-logout']` にしました。この OP で、エンドユーザーがログアウトを選んでセッションが消されるのは、`rp-initiated-logout` の logout エンドポイントだけだからです。理由はケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) の「根拠」に書きました。`requires` を満たさない組み合わせは、`assertFeatureDependencies()` が止めます。たとえば `--enable backchannel-logout` だけを名指すと、`Feature "backchannel-logout" requires the rp-initiated-logout feature: the Logout Tokens are sent when ...` のエラーになります。`--flow` の文書を読む `normalizeFeatures()` も、同じ関数で止めます。
- `requiresReason` は、`jwt-introspection-response` の項目と同じく、前提の機能を有効にしないと何が生成されないかを書きました。3 つとも、`rp-initiated-logout` を有効にしないと logout エンドポイント（end session endpoint）が生成されないことを理由にしています。
- `summary` は、`--help` に出る 1 行です。計画より長くし、有効にすると OP が何をするか（ID Token に `sid` を入れるか、`POST /register` で何を登録できるか）まで書きました。
- `frameworks` と `runtimes` は、すべてにしました。各機能のディレクトリへ移した純関数のファイル（`logout-token-claims.ts`、`logout-request.ts`、`logout-uri.ts`、`session-state.ts` など）は、ほかのモジュールを import せず、Web 標準の API（`URL`、`URLSearchParams`、`TextEncoder`、`crypto.subtle`。`rp-initiated-logout` の `end-session-request.ts` は `atob` と `TextDecoder` も）を使います。RP への POST は、`ProviderDependencies` の `outboundFetch`（クライアントが登録した URL に使う `fetch`）で送ります。
- 並べる位置は、`rp-initiated-logout` のすぐ後にしました。前提にする機能より後に並べるのは、`hybrid-flow`（`implicit-flow` の後）と同じです。3 つの順は、実装した順です。`frontchannel-logout` を `backchannel-logout` の後にしたので、動的クライアント登録のパイプラインでも、`frontchannel-logout` のステップ（`validate-frontchannel-logout-metadata`）が `after` に `backchannel-logout` のステップを挙げ、`backchannel-logout` のステップの定義を変えずに済みました。`session-management` は、問い 9 の答えを待ってから足したので、最後になりました。

3 つの機能のコード（テストを除く）は、`rp-initiated-logout` のコードを import しません。
import の境界の lint はテストのファイルを読まないので、3 つの機能の `feature.test.ts` が `rp-initiated-logout` の logout の画面を import していても、lint は通ります。
`requires` の JSDoc は、前提の機能を、コードが import する機能としか書いていませんでした。
計画では、import しないときは、この JSDoc に、前提の機能が無いと働かない機能も挙げると書き足すとしていたので、コミット c5dd1a6 で書き足しました。

```diff lang="ts" title="packages/cli/src/registry.ts（c5dd1a6 の差分の抜粋）"
- * is generated by default (tier), which features its code imports (requires),
+ * is generated by default (tier), which features it needs (requires),
  * the packages its generated code imports, and the frameworks and runtimes it
  * is generated for. The import-boundary lint
  * (.github/scripts/lint-import-boundaries.mjs) reads `requires` from this file:
  * features/<a>/ may import features/<b>/ only when the entry of a lists b.
+ * A feature can also require one it does not import: backchannel-logout runs
+ * only when the end session endpoint of rp-initiated-logout ends a session.
@@
-  /** The features the code of this one imports; enabling it without them is an error. */
+  /**
+   * The features this one needs: the ones its code imports, or the one whose
+   * endpoint runs it (requiresReason says which). Enabling it without them is an error.
+   */
   readonly requires: readonly string[];
@@
- * Cross-feature dependencies: a feature whose code imports another one
- * (requires in the registry) cannot be generated without it.
+ * Cross-feature dependencies: a feature that needs another one (requires in
+ * the registry: its code imports it, or it runs from that one's endpoint)
+ * cannot be generated without it.
```

段と置き場所について比べた形は、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) に書きました。
はじめに実装したのは、実験的な機能（experimental）にし、純関数を `@maronn-openid-connect/experimental` に置く形（そのケースの案 D）です。
人が、experimental にする意義が分からないと返したので、ケースにして比べ直しました。
stable の段にして既定で生成する形（案 B）では、CLI で生成するすべての OP に、`end_session_endpoint`、ID Token の `sid`、スクリプトから読める Cookie、RP への外向きの送信が入ります。
人は案 A を選びました。

4 つの機能を `EXTENSION_FEATURES` に入れたので、`packages/cli/src/index.ts` の、生成の後に表示される案内と `--help` も直しました。
`EXTENSION_NOTES` は、拡張機能ごとに、生成の後に利用者がすることを書いた文の表です。
`generate` を実行すると、`--enable` で名指した拡張機能が `Extension features enabled:` の行に並び、続けて機能ごとにこの文が表示されます。
表の型は `Record<ExtensionFeatureName, string>` なので、`EXTENSION_FEATURES` に入れた機能の文が無いと型検査で落ちます。
そこで、4 つの機能の文を足しました。

```diff lang="ts" title="packages/cli/src/index.ts（EXTENSION_NOTES）"
   'dynamic-client-registration': 'dynamic-client-registration: Set a registration policy and restrict access to POST /register before deployment.\n',
+  'rp-initiated-logout': 'rp-initiated-logout: Register postLogoutRedirectUris on each client (features/rp-initiated-logout/config.ts); a logout is redirected only to one of them, on an exact match.\n',
+  'backchannel-logout': 'backchannel-logout: Requires rp-initiated-logout. Register backchannelLogoutUri on each client (features/backchannel-logout/config.ts); Logout Tokens are sent only to https URLs of public hosts.\n',
+  'frontchannel-logout': 'frontchannel-logout: Requires rp-initiated-logout. Register frontchannelLogoutUri on each client (features/frontchannel-logout/config.ts), on the origin of one of its redirectUris.\n',
+  'session-management': 'session-management: Requires rp-initiated-logout. RPs embed the check_session_iframe (GET /session/check); its browser state cookie is Secure and SameSite=None, so serve the OP over https.\n',
   'google-login':
```

3 つの機能の文は、`jwt-introspection-response` の文と同じく、前提の機能を `Requires rp-initiated-logout.` で示してから、クライアントの登録に書く値か、OP を https で動かす理由を書きます。
これまで `rp-initiated-logout` は、`Experimental features enabled:` の行に並び、実験的な機能の API が変わりうるという警告（`Warning: experimental features are provided by @maronn-openid-connect/experimental ...`）も表示されていました。
いまは `Extension features enabled:` の行に並び、上の文が表示されます。

`--help` の「Extension features」の段落は、追加の package なしに `features/` へ生成される拡張機能を名前で並べていました。
そこに 4 つの機能を足し、3 つの機能が `rp-initiated-logout` を前提にすることを書き足しました。
段落の 1 行目の一覧（`${extensionFeatures}`）は `EXTENSION_FEATURES` から作られるので、直していません。

```diff lang="ts" title="packages/cli/src/index.ts（--help の Extension features）"
 Extension features (disabled by default): ${extensionFeatures}
-  par, jarm, ciba, jwt-introspection-response and dynamic-client-registration
-  are generated under features/ with no extra package. Enable individually
-  with --enable, e.g. --enable par,jarm. JWT introspection requires introspection.
+  par, jarm, ciba, jwt-introspection-response, dynamic-client-registration,
+  rp-initiated-logout, backchannel-logout, frontchannel-logout and
+  session-management are generated under features/ with no extra package.
+  Enable individually with --enable, e.g. --enable par,jarm. JWT introspection
+  requires introspection; backchannel-logout, frontchannel-logout and
+  session-management require rp-initiated-logout.
```

### 生成元のアプリの features/enabled.ts に並べた

生成元のアプリは、機能の一覧を `features/enabled.ts` に持ちます。
CLI の `renderEnabledFeatures()` は、このファイルの import の行と配列の行のうち、有効にしなかった機能の行を消します。
そのため、行の形（`import { 名前 } from './<機能>/feature.js';` と、配列の `  名前,`）を変えずに、registry と同じ位置へ足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/enabled.ts"
 import { rpInitiatedLogout } from './rp-initiated-logout/feature.js';
+import { backchannelLogout } from './backchannel-logout/feature.js';
+import { frontchannelLogout } from './frontchannel-logout/feature.js';
+import { sessionManagement } from './session-management/feature.js';
 import { dynamicClientRegistration } from './dynamic-client-registration/feature.js';
@@
   rpInitiatedLogout,
+  backchannelLogout,
+  frontchannelLogout,
+  sessionManagement,
   dynamicClientRegistration,
```

Next.js の `apps/nextjs/src/app/_oidc-provider/features/enabled.ts` にも、拡張子の無い import（`'./backchannel-logout/feature'` など）で同じ行を足しました。
生成元のアプリは、すべての機能を並べているので、アプリ自身では 3 つの機能が有効になります。
そのため、`apps/hono` と `apps/nextjs` で走らせる E2E の OP でも、成功の認可レスポンスに `session_state` が付きます。

機能のディレクトリは、`features/backchannel-logout/`、`features/frontchannel-logout/`、`features/session-management/`（Next.js は `_oidc-provider/features/<機能>/`）に作りました。
Hono の `session-management` は、`feature.ts` の `routes` に check_session_iframe のルート（`GET /session/check` と `GET /session/check/origin`）を持ちます。
Next.js では、そのルートをルートグループ `(session-management)/session/check/` の Route Handler に置き、`feature.ts` には `routes` を持たせていません。
`backchannel-logout` と `frontchannel-logout` は、自分のエンドポイントを持ちません。
ディレクトリの中身は、機能ごとのページで示します。

### 4 つの機能の処理を各機能のディレクトリへ移した

ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) で人が選んだ案 A に合わせて、`packages/experimental/src/` の 4 つのディレクトリの関数とテストを、Hono の `features/<機能名>/` と Next.js の `_oidc-provider/features/<機能名>/` へ移しました。
関数の名前、引数、振る舞いは変えていません。
移した先のファイルは次のとおりです。

- `rp-initiated-logout/request.ts` を `rp-initiated-logout/end-session-request.ts`（`parseEndSessionRequest()`、`extractIdTokenHintAudience()`）に移しました。機能のディレクトリには、ログアウトのリクエストを読む `request.ts` がもうあるので、名前を変えました。
- `rp-initiated-logout/decision.ts`（`decideLogoutFlow()`）と `rp-initiated-logout/redirect.ts`（`resolvePostLogoutRedirect()`）は、同じ名前で移しました。
- `backchannel-logout/logout-token.ts` を、`backchannel-logout/logout-token-claims.ts`（`buildLogoutTokenClaims()`、`LOGOUT_TOKEN_TYPE`、`BACKCHANNEL_LOGOUT_EVENT`）と `backchannel-logout/logout-request.ts`（`buildLogoutRequestBody()`、`isSuccessfulLogoutResponse()`）に分けました。機能のディレクトリには、ログアウトトークンに署名する `logout-token.ts` がもうあるので、claim を組み立てる関数と、リクエストの本文と応答を扱う関数に分けました。
- `frontchannel-logout/logout-uri.ts`（`buildFrontChannelLogoutUri()`、`isRegistrableFrontChannelLogoutUri()`）と `session-management/session-state.ts`（`computeSessionState()`、`originOf()`）は、同じ名前で移しました。

関数を使う側は、`@maronn-openid-connect/experimental/<機能名>` の import を、同じ機能のディレクトリのファイルの import に替えました。
Next.js の写しは、import に拡張子 `.js` を付けないことだけが違います。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts"
-import {
-  decideLogoutFlow,
-  extractIdTokenHintAudience,
-  parseEndSessionRequest,
-  resolvePostLogoutRedirect,
-} from '@maronn-openid-connect/experimental/rp-initiated-logout';
+import { decideLogoutFlow } from '../../../decision.js';
+import { extractIdTokenHintAudience, parseEndSessionRequest } from '../../../end-session-request.js';
+import { resolvePostLogoutRedirect } from '../../../redirect.js';
 import {
   IdTokenHintError,
```

移したファイルの先頭の JSDoc からは、API が安定していないと断る行を消しました。
使う側のコメントからも、処理が `@maronn-openid-connect/experimental` にあると書いた部分を消しました。

`@maronn-openid-connect/experimental` からは、4 つの subpath を `package.json` の `exports` から消し、`src/` の 4 つのディレクトリを消しました。

```diff lang="json" title="packages/experimental/package.json（exports）"
-    "./backchannel-logout": {
-      "types": "./dist/backchannel-logout/index.d.ts",
-      "import": "./dist/backchannel-logout/index.js"
-    },
     "./device-authorization-grant": {
       "types": "./dist/device-authorization-grant/index.d.ts",
       "import": "./dist/device-authorization-grant/index.js"
     },
-    "./frontchannel-logout": {
-      "types": "./dist/frontchannel-logout/index.d.ts",
-      "import": "./dist/frontchannel-logout/index.js"
-    },
     "./id-jag": {
       "types": "./dist/id-jag/index.d.ts",
       "import": "./dist/id-jag/index.js"
     },
-    "./rp-initiated-logout": {
-      "types": "./dist/rp-initiated-logout/index.d.ts",
-      "import": "./dist/rp-initiated-logout/index.js"
-    },
-    "./session-management": {
-      "types": "./dist/session-management/index.d.ts",
-      "import": "./dist/session-management/index.js"
-    },
```

`backchannel-logout`、`frontchannel-logout`、`session-management` の 3 つは、この対応で足し、まだ公開していない subpath です。
`rp-initiated-logout` は公開した subpath なので、消すことは、それを直接 import する利用者にとって壊れる変更になります。
以前の CLI で `--enable rp-initiated-logout` を付けて生成した OP は、この subpath を import しています。
そのため、2 つの changeset に、公開を終えたことと、新しい CLI で生成し直す移し方を書きました（下の「生成するサンプルとドキュメントを合わせた」）。

### 共通の部分を base に置き、session フックでつないだ

機能に属さないコード（base）は、機能のディレクトリを import できません。
import の境界の lint（`.github/scripts/lint-import-boundaries.mjs`）が、base から機能のディレクトリへの import を止めます。
一方で、3 つの機能は、base が持つ処理に手を入れる必要があります。

- `backchannel-logout` と `frontchannel-logout` は、ID Token の `sid` と、セッションにログインしたクライアントの記録を使います。どちらも、base の関数（`idTokenSidOf()` と `recordLoggedInClient()`）が、ID Token を発行する場所と、クライアントにグラントを渡す場所で作ります。
- `session-management` は、成功の認可レスポンスに `session_state` を足し、ブラウザ状態の Cookie を付けます。認可レスポンスを組み立てるのは、認可エンドポイントと同意のエンドポイントの base のステップと、インプリシットフローとハイブリッドフローの機能のステップです。
- 3 つとも、logout エンドポイントがセッションを終えたときに動きます（logout token の POST、iframe で開く URI、ブラウザ状態の Cookie の上書き）。logout エンドポイントのステップは `rp-initiated-logout` の機能のコードで、ほかの機能を import できません。

そこで、`sid` とクライアントの記録は base に置き、機能は、base が読む `session` フックで、自分が何を必要とするかを知らせる形にしました。
`Feature` に足したのは、次の `session` メンバーです。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（Feature の session）"
  /** What the feature needs of the browser sessions (the session_id cookie, session.ts). */
  readonly session?: {
    /**
     * true: the provider puts sid into the ID Tokens it issues for a browser
     * session and records the clients the session logged into
     * (BrowserSessionStorage.addClient()), so the logout endpoint knows whom
     * to tell when it ends the session.
     */
    readonly identifiesSessions?: boolean;
    /**
     * Called for every successful authorization response of a browser
     * session (the authorization code, and the tokens of the Implicit and
     * Hybrid Flows, with or without the consent screen; never an error
     * response): what it returns is added to that response.
     */
    readonly authorizationResponse?: (input: SessionAuthorizationResponseInput) => Promise<Partial<AuthorizationResponseExtras>>;
    /**
     * Called after the logout endpoint deleted a browser session, with the
     * clients the session had logged into: a feature that notifies them does
     * it here.
     */
    readonly ended?: (deps: SessionEndedDependencies, input: SessionEndedInput) => Promise<SessionEndedResult>;
  };
```

2 つの関数のメンバーの入力と結果は、同じファイルに名前の付いた型として置きました。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（session のフックの型）"
/** The successful authorization response a session.authorizationResponse hook adds to. */
export interface SessionAuthorizationResponseInput {
  /** The client the response goes to. */
  clientId: string;
  /** The redirect URI the response goes to. */
  redirectUri: string;
  /**
   * The session id of the session cookie of the browser session the End-User
   * was authenticated with. Whoever holds it is signed in as the End-User, so
   * it never leaves the provider as it is.
   */
  sessionId: string;
}

/** What the features add to a successful authorization response. */
export interface AuthorizationResponseExtras {
  /**
   * Parameters the response carries besides its own (session_state, OIDC
   * Session Management 1.0 §2), in every response mode: they are added
   * before the response mode encodes the response.
   */
  parameters: Record<string, string>;
  /** Set-Cookie values the HTTP response of the authorization response carries. */
  cookies: string[];
}

/**
 * The dependencies a session.ended hook reads: the settings, the registered
 * clients (their logout URIs), the ID Token signing keys (a logout token is
 * signed like the ID Tokens of its client) and the fetch for the URLs a
 * client registered.
 */
export type SessionEndedDependencies = Pick<
  ProviderDependencies,
  'config' | 'clientResolver' | 'idTokenSigningKeys' | 'outboundFetch'
>;

/** The browser session the logout endpoint ended, as a session.ended hook reads it. */
export interface SessionEndedInput {
  /**
   * The session id of the session cookie. Whoever holds it is signed in as
   * the End-User, so it never leaves the provider: send sid instead.
   */
  sessionId: string;
  /** The sid of the session, as its ID Tokens carry it (sessionIdClaimOf() of session.ts). */
  sid: string;
  /** The End-User of the session. */
  subject: string;
  /** The clients the session logged into (BrowserSessionStorage.listClients()), without duplicates and in no set order. */
  clientIds: readonly string[];
}

/** What a session.ended hook adds to the answer of the logout endpoint. */
export interface SessionEndedResult {
  /** Set-Cookie values the answer carries. */
  cookies?: string[];
  /** URIs the logout page opens, one iframe each (OIDC Front-Channel Logout 1.0 §3). */
  frontchannelLogoutUris?: string[];
}
```

計画から変えたのは、`ended` の 2 つの引数です。

- 依存は、計画では `ProviderDependencies` をそのまま渡すとしていました。実装では、フックが読む 4 つの値（設定、ログアウトの URI を読む登録済みのクライアント、logout token を署名する ID Token の署名鍵、クライアントが登録した URL に使う `fetch`）だけの `Pick` にしました。そのため、logout エンドポイントの 2 つのステップ（`process-end-session-request.ts` と `approve-logout.ts`）の依存の型も、`ProviderDependencies` 全体ではなく、この 4 つにブラウザのセッションのストアなど自分が使う値を足した `Pick` で済んでいます。
- 入力には、セッション ID、エンドユーザー、クライアントの一覧に加えて、`sid` を足しました。base の `endBrowserSession()`（`session-end.ts`）が、ID Token の `sid` と同じ関数 `sessionIdClaimOf()` で一度だけ計算して渡します。`backchannel-logout` と `frontchannel-logout` は、自分で計算せずに、ID Token と同じ値を RP へ送れます。

3 つの機能は、`session` を次のように持ちます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/feature.ts（session の抜粋）"
  session: {
    // Back-Channel Logout 1.0 §2.1 / §2.3: sid in the ID Tokens, and the clients each session logged into.
    identifiesSessions: true,
    // Back-Channel Logout 1.0 §2.5: the Logout Tokens are sent before the logout endpoint answers; the browser gets nothing.
    ended: async (deps, input) => {
      await notifyBackchannelLogout(deps, input);
      return {};
    },
  },
```

```ts title="apps/hono/src/oidc-provider/features/frontchannel-logout/feature.ts（session の抜粋）"
  session: {
    // Front-Channel Logout 1.0 §3: sid in the ID Tokens, and the clients each session logged into.
    identifiesSessions: true,
    // Front-Channel Logout 1.0 §2 / §3: the logout URIs of the clients of the session, with iss and sid.
    ended: frontchannelLogoutUrisOf,
  },
```

```ts title="apps/hono/src/oidc-provider/features/session-management/feature.ts（session の抜粋）"
  session: {
    // Session Management 1.0 §2: session_state in every successful authentication response, with the browser state cookie.
    authorizationResponse: sessionStateResponseOf,
    // Session Management 1.0 §3.2: a logout changes the browser state, so the iframe answers "changed".
    ended: overwriteBrowserState,
  },
```

計画では 3 つとも `identifiesSessions` を `true` にするとしていましたが、`session-management` は持ちません。
問い 9 で人が選んだ案 A では、ブラウザ状態の値を、`sid` ではなく、セッション ID から別の接頭辞で計算します。
そのため、`session-management` は、`sid` もクライアントの記録も読みません。
Session Management だけを有効にした OP の ID Token に `sid` が入らないことは、ケース [ID Token に sid を入れる](../session-id/sid-in-id-token/) で扱います。

base は、フックを `features/feature.ts` の 3 つの関数で読みます。
そのうち `identifiesSessionsOf()` は、次の形です。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（identifiesSessionsOf）"
/**
 * 機能のどれかがブラウザのセッションをクライアントに示すなら `true` を返す。
 *
 * `true` のとき、OP はブラウザのセッションで発行する ID トークンに `sid` を入れ、そのセッションでログインしたクライアントを記録する。
 * どの機能も `session.identifiesSessions` を `true` にしなければ `false` を返し、ID トークンもストアの中身も、この機能のない OP と同じになる。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec OIDC Back-Channel Logout 1.0 §2.1
 */
export function identifiesSessionsOf(features: readonly Feature[]): boolean {
  return features.some((feature) => feature.session?.identifiesSessions === true);
}
```

3 つの関数と、それを呼ぶ base のコードは、次のとおりです。
呼ぶ側のコードは、それぞれのページで示します。

- `identifiesSessionsOf(features)`：上のとおり、機能のどれかが `identifiesSessions` を `true` にしていれば `true` を返します。base の `logged-in-clients.ts` の `recordLoggedInClient()` は、`true` のときだけクライアントを記録し、`idTokenSidOf()` は、`true` のときだけ ID Token に入れる `sid` を返します。[セッションにログインしたクライアントを記録する](../logged-in-clients/) と [ID Token に sid を入れる](../session-id/) が示します。
- `authorizationResponseExtrasOf(features, input)`：機能の `authorizationResponse` を機能の順に一つずつ呼び、パラメーターを重ね（同じ名前は後の機能の値にします）、Cookie をつないで返します。base の `session-response.ts` の `sessionResponseExtrasOf()` が、セッション ID があるときだけこの関数を呼びます。`sessionResponseExtrasOf()` を呼ぶのは、成功の認可レスポンスを組み立てる 4 つのステップ（認可エンドポイントの `issue-authorization-code.ts`、同意の `build-authorization-response.ts`、インプリシットフローとハイブリッドフローの同意のステップ）です。[check_session_iframe と session_state を出す](../session-management/) が示します。
- `sessionEndedOf(features, deps, input)`：機能の `ended` を機能の順に一つずつ呼び、返った Cookie とフロントチャネルのログアウトの URI をつないで返します。base の `session-end.ts` の `endBrowserSession()` が、機能を一つずつ渡してこの関数を呼び、一つの機能が投げたエラーで、ほかの機能の通知と Cookie を落とさないようにしています。[セッションにログインしたクライアントを記録する](../logged-in-clients/) が示します。

`session-response.ts` と `session-end.ts` を base に置いたのは、フックを読む場所が、`features/enabled.ts` を import できないモジュールにあるからです。
インプリシットフローとハイブリッドフローのレスポンスタイプのハンドラは、その機能の `feature.ts` が import します。
ハンドラが `features/enabled.ts` まで import すると、モジュールの循環で、`feature.ts` がハンドラを読む時点でハンドラがまだ定義されていない状態になります。
そこで、ハンドラの分は、認可エンドポイントの base のステップ（`issue-authorization-code.ts`）が `sessionResponseExtrasOf()` で求めて、ハンドラの入力に渡します。
logout エンドポイントのステップは `rp-initiated-logout` の機能のコードで、ほかの機能を import できないので、base の `session-end.ts` が `features/enabled.ts` を読んで、機能の `ended` を呼びます。

フックで読む形にしたのは、`discoveryOf()` や `responseTypesOf()` と同じく、base が機能の一覧（`features/enabled.ts`）だけを読めば済むからです。
3 つのどれも有効にしない OP では、`identifiesSessionsOf(features)` が `false` になり、`sid` もクライアントの記録も作られません。
`authorizationResponseExtrasOf()` と `sessionEndedOf()` も、フックを持つ機能が無いので、何も足しません。

Next.js の `apps/nextjs/src/app/_oidc-provider/features/feature.ts` にも、同じ型、同じフック、同じ 3 つの関数を置きました。
`session-response.ts`、`session-end.ts`、`logged-in-clients.ts` も、Next.js の `_oidc-provider/` に同じ関数を置きました。

採らなかった形は、次の 3 つです。

- 共通の部分を、機能のどれか（たとえば `backchannel-logout`）に置き、それを使うほかの機能にその機能を前提にさせる形です。Front-Channel Logout だけを使いたい利用者の OP にも、RP への送信のコードが生成されます。
- 共通の部分を 4 つ目の機能にし、それを使う機能に、その機能を前提にさせる形です。前提の機能は自動では有効にならないので、利用者は、単独では働かない機能をもう一つ `--enable` で名指すことになります。
- フックではなく、パイプラインの owner block（`// [step-id] (feature: <id>) ...`）で機能の処理を呼ぶ形です。owner block は、パイプラインのファイル（`pipeline.ts`、Next.js では `route.ts` も）にだけ置けます。セッションを消すのは、logout エンドポイントの 2 つのステップの中です。認可レスポンスを組み立てる場所も、認可エンドポイント、同意、インプリシットフロー、ハイブリッドフローにまたがります。owner block にすると、ステップの中で呼ぶ処理をパイプラインへ出し、その場所ごとにブロックを置くことになります。

ログインしたクライアントの記録をどのストアに持つかは、ケース [ログインしたクライアントの記録の置き場所](../logged-in-clients/client-record-store/) で決めました。
2026-12-15 に問い 5 として尋ね、人が、base のストアの契約（`BrowserSessionStorage`）に記録のメソッドを足す案 A を選びました。
この案では、3 つの機能を有効にしない OP のストアにも、`addClient()` と `listClients()` が要ります。
`--db sql` の OP では、ブラウザのセッションを消すときにテーブル `browser_session_clients` の行も消すので、以前の CLI で作ったデータベースは、3 つの機能を有効にしなくても `schema.sql` を実行し直す必要があります。
このことは、CLI の changeset と、ドキュメントのテーブルの一覧に書きました。

### 生成するサンプルとドキュメントを合わせた

OIDF Conformance Suite の OP は、既定で `samples/hono-cloudflare` から起動されます（`tests/conformance/scripts/run-op.sh` の `CONFORMANCE_SAMPLE_APP`）。
そこで、このサンプルの生成のコマンドに、3 つの `--enable` を足しました。
サンプルは手で直さず、CLI をビルドしてから `pnpm --filter "./samples/*" run generate` で生成し直しました。

```diff lang="json" title="samples/hono-cloudflare/package.json（generate）"
-    "generate": "maronn-oidc generate hono --enable par --enable dpop --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
+    "generate": "maronn-oidc generate hono --enable par --enable dpop --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable session-management --enable backchannel-logout --enable frontchannel-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
```

ほかの 3 つのサンプル（`express-flyio`、`fastify-flyio`、`nextjs-vercel`）は、`rp-initiated-logout` を有効にしていないので、3 つの機能も足していません。

このサンプルは、FAPI 2.0 の認定計画も走らせます。
`backchannel-logout` と `frontchannel-logout` を有効にしたので、このサンプルの ID Token には `sid` が入ります。
FAPI 2.0 の計画の `fapi2-security-profile-final-test-claims-parameter-identity-claims` は、Suite が知らないクレームを ID Token に見つけると WARNING を出し、Suite は `sid` を知りません。
そこで、`tests/conformance/scripts/create-op-config.mjs` の FAPI 2.0 の計画に、この WARNING を予期した WARNING として書き、実行のスクリプトが Suite の実行に渡すようにしました。
中身は、[ログアウトの認定計画を手元と CI で走らせる](../conformance/) のページで示します。

ドキュメントは、次のように直しました。

- ライブラリのドキュメントに、3 つの機能のページ（`backchannel-logout.md`、`frontchannel-logout.md`、`session-management.md`）を足しました。はじめは `docs/library-document/src/content/docs/experimental/` に足し、実験的な機能の一覧（`experimental/index.md`）にも行を足していました。4 つの機能を拡張機能にしたときに、3 つのページと `rp-initiated-logout.md` を `guides/` へ移し、一覧から 4 行を消しました。サイドバー（`astro.config.mjs`）では、4 つのページを Guides の節の CIBA の後に並べ、`/experimental/rp-initiated-logout/` から `guides/rp-initiated-logout/` へのリダイレクトを足しました。`experimental/index.md` の「移行方法」には、4 つのページへのリンクと、`/rp-initiated-logout` の公開を終えたことを足しました。
- `rp-initiated-logout.md` の「対応仕様」の節でスコープ外として挙げていた 3 つの仕様に、それぞれを実装する機能のページへのリンクを足しました。戻り先をクライアントのメタデータに書くこと、フロントチャネルのログアウトの URI を iframe で開く画面、登録されていない戻り先で確認画面を出すことも書き足しました。
- `packages/cli/README.md` で Next.js のルートグループを並べた段落に `(session-management)` を足しました。画面のエンドポイントの一覧（`--flow` でステップを並べ替えられないエンドポイント、`page.ts` の一覧）に `check-session` と `features/session-management/endpoints/check-session/page.ts` を足し、`docs/library-document/src/content/docs/guides/cli.md` と、CLI の `--help`（`packages/cli/src/index.ts`）の同じ一覧も合わせました。テーブル `browser_session_clients` と KV のキー `browser_session_clients:<session_id>` も、両方のドキュメントの一覧に足しました。
- `packages/experimental/README.md` には、はじめ 3 つの入口（`backchannel-logout`、`frontchannel-logout`、`session-management`）の行を足しました。処理を各機能のディレクトリへ移したときに、`rp-initiated-logout` の行とあわせて 4 行を消し、「移行方法」に 4 つの機能を足しました。
- `.changeset/` に、`@maronn-openid-connect/cli`（minor）の `cli-logout-profiles.md` と、`@maronn-openid-connect/experimental`（patch）の `experimental-logout-profiles.md` を足しました。CLI の changeset は、3 つの機能を拡張機能として足したことと、「ログアウトの 4 つの機能の置き場所」の項目で、公開した版で実験的な機能だった `rp-initiated-logout` が拡張機能に変わり、4 つとも `--enable` で選んだときだけ生成されることと、以前の CLI で `--enable rp-initiated-logout` を付けて生成した OP は生成し直すことを書いています。experimental の changeset は、RP-Initiated Logout の関数を CLI がどのファイルに生成するかと、`/rp-initiated-logout` の公開を終えたことを書いています。

### テストを足した

CLI のテストは、次のファイルに足し、今ある期待値を直しました。

- `packages/cli/src/__tests__/features.test.ts`：`EXTENSION_FEATURES` が 4 つの機能を `dynamic-client-registration` の後に並べること、`EXPERIMENTAL_FEATURES` に入らないこと、既定で無効なこと、`--enable` で有効になることを、今ある期待値に 3 つの機能を足し、`rp-initiated-logout` を実験的な機能の一覧から拡張機能の一覧へ移して確かめます。`rp-initiated-logout` を有効にせずに 3 つのどれかを有効にするとエラーで止まり、一緒に有効にすれば止まらないことを、機能ごとのテストで確かめます。
- `packages/cli/src/__tests__/cli.test.ts`：知らない機能のエラーと `--help` が並べる拡張機能の一覧に、4 つの機能を足しました。`rp-initiated-logout` は、実験的な機能の一覧から移しました。
- 同じ `cli.test.ts` に、「should generate the logout features and their helpers locally across frameworks」を足しました。Hono、Express、Fastify、Next.js のそれぞれで 4 つの機能を有効にして生成し、移した 7 つのファイルが `features/` の下にあることと、生成したコードに `@maronn-openid-connect/experimental` の import もテストのファイルも無いことを確かめます。生成の出力が `@maronn-openid-connect/experimental` を名指さず、4 つの機能を拡張機能として並べることも確かめます。
- 実験的な機能をいくつ有効にしても、依存のインストールの案内に `@maronn-openid-connect/experimental` が一度だけ入ることを確かめるテスト（describe「install guidance」）は、名指す機能を、`par` と拡張機能になった `rp-initiated-logout` から、実験的な機能の `token-exchange` と `device-authorization-grant` に替えました。
- `packages/cli/src/__tests__/explain.test.ts`：`explain` の地図で、`rp-initiated-logout` が `--enable rp-initiated-logout` で有効になる拡張機能で、`packages` が空であることを確かめます。
- 同じ `cli.test.ts` に、describe「--enable backchannel-logout, frontchannel-logout and session-management」を足し、3 つの機能を有効にしたときと、しないときに生成されるファイルを確かめます。計画したテストで、実装の後に足しました。
  - Hono と Next.js で、`rp-initiated-logout` と 3 つのどれか一つを有効にすると、3 つのうちその機能のディレクトリだけが生成され、`features/enabled.ts` にその機能の import の行が入ることを、機能ごとに確かめます。Hono では、`features/enabled.ts` の配列で `rpInitiatedLogout` の次にその機能が並ぶことと、`.maronn-openid-connect.json` の `features` でその機能が `true` になることも確かめます。
  - Next.js では、ルートグループ `(session-management)` が、`session-management` を有効にしたときだけ生成されることを確かめます。そのときは、check_session_iframe の `session/check/route.ts`、`session/check/endpoint.ts`、`session/check/origin/route.ts` が、そのルートグループに入ります。
  - `rp-initiated-logout` だけを有効にしたときは、3 つの機能のディレクトリが生成されず、`features/enabled.ts` に 3 つの機能の名前が入らないことを確かめます。Hono では `.maronn-openid-connect.json` の 3 つの値が `false` になることを、Next.js では `(session-management)` が生成されないことも確かめます。
- `packages/cli/src/__tests__/flow-catalog.test.ts`：すべての機能を有効にした設定（`ALL_FEATURES`）に 3 つの機能を足し、`session-management` が足す check_session_iframe のエンドポイント（`check-session`）が、フロー文書のエンドポイントの一覧に入ることを確かめます。

生成した OP が型検査を通るかは、`pnpm --filter @maronn-openid-connect/cli test:matrix` が確かめます。
このスクリプトは、Hono、Express、Fastify、Next.js のそれぞれで、機能を一つずつ（前提の機能と一緒に）有効にした組み合わせを生成し、`tsc --noEmit` にかけます。
実装のときに走らせ、164 の組み合わせがすべて型検査を通りました。

フックを読む関数のテストは、Hono と Next.js の `features/feature.test.ts` に足しました。

- `identifiesSessionsOf()`：`identifiesSessions` を `true` にした機能が一つでもある一覧で `true` を、無い一覧（`false` にした機能と、`ended` だけを持つ機能を含む）で `false` を返すことを確かめます。
- `authorizationResponseExtrasOf()`：フックを持つ機能だけを機能の順に呼び、パラメーターを後の機能の値で重ね、Cookie をつなぐこと、フックを持つ機能が無ければ空を返すこと、フックが投げたエラーをそのまま投げることを確かめます。
- `sessionEndedOf()`：依存と入力をそのまま機能に渡し、返った Cookie と URI を機能の順につなぐこと、前の機能が終わってから次の機能を呼ぶこと、フックを持つ機能が無ければ空を返すこと、フックが投げたエラーをそのまま投げることを確かめます。

3 つの機能の `feature.test.ts` は、機能が `session` に何を持つかと、`identifiesSessionsOf()` に渡したときの値を確かめます。
`backchannel-logout` と `frontchannel-logout` は `true` に、`session-management` は `false` になります。
Next.js には、`frontchannel-logout` と `session-management` の `feature.test.ts` があり、`backchannel-logout` の `feature.test.ts` はありません。

## 検討事項

この方針の下にあるケースは 2 つです。

- [ログアウトのプロファイルごとに機能を分ける](./feature-split/)：上の「registry に 3 つの拡張機能を足した」で、`FEATURE_REGISTRY` に何行を足し、どの機能を前提にするかから出てきた検討です。3 つの仕様は、どれも、ほかのログアウトの仕様と別に使っても組み合わせて使ってもよいと書いているので、分け方には選ぶ余地があります。記録では 4 つの案を比べました。2026-12-15 に会話で問い 1 として尋ね、人が、3 つの機能に分けて `rp-initiated-logout` を前提にする案 A を選び、その形で実装しました。
- [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/)：上の「registry に 3 つの拡張機能を足した」で、各項目の `tier` と `packages` に何を書くかから出てきた検討です。実装した後に、人が会話で、experimental にする意義が分からず、全部 apps の features に含めればよいのではないかと返したので、ケースにしました。4 つの仕様は、どれも OP が選んで持つ仕様なので、既定で生成するかと、処理を置くパッケージには選ぶ余地があります。2026-12-15 に会話で尋ね、人が、`rp-initiated-logout` も含めた 4 つの機能の処理を各機能のディレクトリへ移し、`--enable` で選んだときだけ生成する案 A を選び、その形で実装しました。

registry に並べる順、共通の部分を base に置いてフックでつなぐ形、サンプルとドキュメントの範囲は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。
`session-management` が `identifiesSessions` を持たないことは、ID Token に `sid` が入るかを変えますが、その振る舞いはケース [ID Token に sid を入れる](../session-id/sid-in-id-token/) で扱うので、このページにケースを置いていません。


## 合意

- 2026-12-15：気になる点が返された。ログアウトの機能をわざわざ experimental に設定する意義が分からない。普通に全部、apps の features に含めればよいのではないか。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、人が、ログアウトの機能を experimental にする意義が分からないと気になる点を返した。ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./feature-placement/) で人が選んだ案 A に合わせて、4 つの機能を拡張機能にし、処理を `packages/experimental` から各機能のディレクトリへ移し、registry、CLI の生成後の案内と `--help`、ドキュメント、changeset、CLI のテストを直した。関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` にある。
