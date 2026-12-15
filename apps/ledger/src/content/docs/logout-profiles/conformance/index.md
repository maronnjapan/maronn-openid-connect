---
title: "ログアウトの認定計画を手元と CI で走らせる"
description: OIDF Conformance Suite のログアウトの 4 つの認定計画を、サンプル hono-cloudflare の OP に、OP が答える 6 つの response_type ごとに走らせるための、設定を作るスクリプト、実行のスクリプト、ワークフローの変更と、まだ確かめていない範囲。
status: proposed
focus: [discovery, check, redirectCheck, backchannel, frontchannel]
---

## このページを読む目的

ここまでの 8 つの実装方針が OP に足す振る舞いを、OIDF Conformance Suite のログアウトの 4 つの認定計画で確かめる仕組みを、コードで読むページです。
仕組みは、適合性テストのハーネス（`tests/conformance`）と、そのワークフロー（`.github/workflows/conformance.yml`）にあります。
OP を変える前に、ハーネスの変更をこのブランチのコミット 3982f15 で入れました。
「実装」の最後の 2 つの手順に、手元で 1 つの計画を走らせて確かめたことと、まだ確かめていないことを分けて書きました。
このページは、この対応の最後の実装方針です。

## 判断してほしいこと

- 4 つの計画を、どれも 6 つの `response_type` で走らせる形でよいか。計画を Suite に渡す文字列を `response_type` ごとに 1 行にし、1 回の実行で 6 行を続けて流します。RP-Initiated Logout OP の計画では、1 回の実行で 66 のモジュールが走ります。CI のジョブの上限の 40 分に収まるかは、まだ計っていません。
- スクリーンショットを求める 8 つのモジュールを、ブラウザの自動操作で OP の画面を待って Suite に渡し、人を待たずに終える形でよいか。この形では、自動操作が OP の画面の英語の文言を待つので、文言を変えるときは自動操作も一緒に直します。Suite は、画像の代わりに画面の HTML を残します。その記録で認定に出せるかは、確かめていません。
- 4 つの計画を、サンプル `hono-cloudflare` だけで走らせる範囲でよいか。
- `run-conformance` のラベルを付けた PR の CI に、4 つの計画をいまから入れておいてよいか。OP の実装が揃うまで、計画は落ちます。
- 問い 9 の答えを待つ間も、Session OP の計画をハーネスとワークフローに残しておいてよいか。問い 9 は、2026-12-15 に案を出し直し、答えはまだです。Session Management を実装しない案 C になれば、この計画を外します。

`post-logout-redirect-uris.json` と環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` を消すことは、問い 3 の答えに従う作業なので、ここでは判断を求めません。

## いま見ているところ

このページは OP のコードを変えません。
色を付けた 5 つの箱を、4 つの計画のどのモジュールが確かめるかを、ここに書きます。

- 「ディスカバリ」：4 つの計画の最初のモジュール（`oidcc-rp-initiated-logout-discovery-endpoint-verification` など）が、`end_session_endpoint` を確かめます。Session OP の計画は `check_session_iframe` も確かめます。Front-Channel Logout OP の計画は `frontchannel_logout_supported` と `frontchannel_logout_session_supported` を、Back-Channel Logout OP の計画は `backchannel_logout_supported` と `backchannel_logout_session_supported` を確かめます。
- 「post_logout_redirect_uri が登録されたものか」：RP-Initiated Logout OP の計画の `oidcc-rp-initiated-logout-bad-post-logout-redirect-uri` と `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri` が、登録されていない値を送ります。モジュールは、OP がリダイレクトせずに、エラーか、ログアウトしてよいかを確かめる画面を出すことを求めます。
- 「check_session_iframe」：Session OP の計画の `oidcc-session-management-rp-initiated-logout` が、ログアウトの前に `unchanged`、後に `changed` が返ることを確かめます。
- 「iframe で開く」：Front-Channel Logout OP の計画の `oidcc-frontchannel-rp-initiated-logout` が、Suite の `frontchannel_logout_uri` が開かれ、`iss` が OP の issuer と、`sid` が ID Token の `sid` と合うことを確かめます。
- 「logout token を POST する」：Back-Channel Logout OP の計画の `oidcc-backchannel-rp-initiated-logout` が、Suite の `backchannel_logout_uri` に届いた logout token の署名と claim を確かめます。

ディスカバリのほかのモジュールは、どれも、RP-Initiated Logout でエンドユーザーをログアウトさせてから確かめます。
5 つの箱の振る舞いは、手前の 8 つのページが決めて実装します。
OP の実装が揃う前に、このページの設定を作るスクリプトと runner のスクリプトで RP-Initiated Logout OP の計画を走らせ、いまの OP が落ちるモジュールを確かめました（下の「2026-12-15 に、RP-Initiated Logout OP の計画を code で走らせた」）。

## 実装

### 4 つの計画を、response_type と登録のしかただけ選んで組む

OIDF の案内のページ（`https://openid.net/certification/connect_op_logout_testing/`）は、ログアウトの認定に、RP-Initiated Logout OP と、ほかの 3 つの少なくとも 1 つを出すよう求めています。
この対応では 4 つすべてを取るので、4 つの計画を足しました。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
// The plans of the logout profiles (connect_op_logout_testing of the OpenID
// Foundation): RP-Initiated Logout OP, and the Session OP, Front-Channel
// Logout OP and Back-Channel Logout OP that are certified together with it.
// Each plan fixes server_metadata=discovery, client_auth_type=client_secret_basic
// and response_mode=default for its modules (OIDCCRpInitiatedLogoutTestPlan,
// OIDCCSessionManagementTestPlan, OIDCCFrontchannelRpInitiatedLogoutTestPlan
// and OIDCCBackchannelRpInitiatedLogoutTestPlan of the conformance suite), so
// a run chooses only response_type and client_registration
// (logoutTestPlanFor()).
export const RP_INITIATED_LOGOUT_OP_TEST_PLAN = 'oidcc-rp-initiated-logout-certification-test-plan';

export const SESSION_MANAGEMENT_OP_TEST_PLAN = 'oidcc-session-management-certification-test-plan';

export const FRONTCHANNEL_LOGOUT_OP_TEST_PLAN = 'oidcc-frontchannel-rp-initiated-logout-certification-test-plan';

export const BACKCHANNEL_LOGOUT_OP_TEST_PLAN = 'oidcc-backchannel-rp-initiated-logout-certification-test-plan';
```

Suite の 4 つの計画は、どれも、ディスカバリの読み方（`server_metadata=discovery`）、クライアントの認証（`client_secret_basic`）、`response_mode`（`default`）を、計画の中で決めています。
残る `response_type` と `client_registration` だけを、計画の名前の後ろに付けて選びます（次の手順の `logoutTestPlanFor()`）。

`client_registration` は、静的なクライアント（`static_client`）にしました。
OIDF の案内のページは、静的なクライアントで計画を走らせる人に、ログアウトの URI を設定に手で書くよう求め、書く値を挙げています。
ハーネスは、その値をクライアントに書いて OP に登録します（2 つ後の手順）。

採らなかったのは、Suite が動的クライアント登録でクライアントを作る `dynamic_client` です。
Suite 自身の CI は、Session OP のほかの 3 つの計画を、こちらで走らせています（`.gitlab-ci/run-tests.sh`）。
`dynamic_client` なら、ログアウトのメタデータを受け付ける登録のステップも、計画で確かめられます。
ただ、そのステップは [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) で足すもので、計画の結果がそのステップの出来に左右され、通知や確認画面の失敗と見分けにくくなります。
登録のステップは、そのページのテストで確かめます。

### 計画を response_type ごとに 1 行にする

OIDF の案内のページは、ログアウトの認定では、実装が答えるすべての `response_type` で計画を走らせて出すよう求めています。
サンプルの OP は、`code` のほかに、`implicit-flow` の機能の 2 つと、`hybrid-flow` の機能の 3 つに答えるので、合わせて 6 つです。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
/**
 * The response types a logout plan runs with: every one the sample OP
 * supports (the Authorization Code Flow, the Implicit Flow and the Hybrid
 * Flow of OIDC Core 1.0 §3). A logout profile has to be run for each
 * response type the OP supports (connect_op_logout_testing).
 */
export const LOGOUT_RESPONSE_TYPES = [
  'code',
  'id_token',
  'id_token token',
  'code id_token',
  'code token',
  'code id_token token',
];

/**
 * The plan argument of run-test-plan.py for one response type of a logout
 * plan, with the static client of the run.
 */
export function logoutTestPlanFor(testPlan, responseType) {
  return `${testPlan}[response_type=${responseType}][client_registration=static_client]`;
}
```

計画の文字列を作る `opTestPlan()` は、ログアウトの計画（`responseTypes` を持つ計画）では、`response_type` ごとに 1 行を作り、改行でつなぎます。

```js title="tests/conformance/scripts/create-op-config.mjs（opTestPlan() の抜粋）"
export function opTestPlan({ plan = 'basic', skipManualReview = false, responseTypes } = {}) {
  const { name, testPlan, modules, manualReviewModules, responseTypes: planResponseTypes } = resolvePlan(plan);
  if (planResponseTypes !== undefined) {
    const selected = responseTypes ?? planResponseTypes;
    const unknown = selected.filter((responseType) => !planResponseTypes.includes(responseType));
    if (unknown.length > 0) {
      throw new Error(
        `CONFORMANCE_PLAN "${name}" runs with these response types only: ${planResponseTypes.join(', ')} (not ${unknown.join(', ')})`,
      );
    }
    return planResponseTypes
      .filter((responseType) => selected.includes(responseType))
      .map((responseType) => logoutTestPlanFor(testPlan, responseType))
      .join('\n');
  }
  if (responseTypes !== undefined) {
    throw new Error(`CONFORMANCE_PLAN "${name}" fixes its response types; CONFORMANCE_RESPONSE_TYPES applies to the logout plans only`);
  }
  // …
}
```

`writeOpConformanceArtifacts()` が、この文字列を `test-plan.txt` に書きます。
1 回の実行で、6 つの行が順に Suite に渡ります（後の手順の `run-suite-runner.sh`）。

環境変数 `CONFORMANCE_RESPONSE_TYPES` に `response_type` をコンマで区切って書くと、その `response_type` の行だけが作られます。
手元で一部の `response_type` だけを走らせるときに使います。

```js title="tests/conformance/scripts/create-op-config.mjs（main() の抜粋）"
    // CONFORMANCE_RESPONSE_TYPES: the response types a logout plan runs with,
    // comma-separated ('code,code id_token'); every one by default.
    responseTypes: process.env.CONFORMANCE_RESPONSE_TYPES
      ? process.env.CONFORMANCE_RESPONSE_TYPES.split(',').map((value) => value.trim()).filter(Boolean)
      : undefined,
```

行の並びは、書いた順によらず、`LOGOUT_RESPONSE_TYPES` の順にします。
OP が答えない `response_type` を書くとエラーになります。
ログアウトのほかの計画に書いてもエラーになります。
ほかの計画は、`response_type` を計画の中で決めているからです。

採らなかった形は 2 つです。

- `code` だけで走らせる形は、OIDF の求めに合いません。
- `response_type` ごとに CI のジョブを分ける形（4 つの計画で 24 のジョブ）は、ジョブを並べて走らせられます。ただ、ジョブごとに CLI とサンプルのビルドと Suite の起動を繰り返します。Suite の `run-test-plan.py` は、1 回の呼び出しで複数の計画を受け取り、計画ごとに結果の zip を書き出すので、計画ごとに 1 つのジョブにまとめました。

### 静的なクライアントに、ログアウトの URI を書く

1 回の実行は、6 つの `response_type` のどれにも同じクライアントを使います。
そこで、クライアントは、6 つの `response_type` をすべて登録した機密クライアントにしました。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
const LOGOUT_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-logout-client',
    clientSecret: 'oidf-logout-client-secret',
    clientType: 'confidential',
    grantTypes: ['authorization_code', 'implicit', 'refresh_token'],
    responseTypes: LOGOUT_RESPONSE_TYPES,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
];
```

Implicit Flow と Hybrid Flow の `response_type` に合わせて、`grantTypes` に `implicit` も入れています。
`client_secret_basic` は、計画が決めているクライアントの認証です。

ログアウトの URI は、Suite が実行の alias の下で受ける URL です。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
function createLogoutMetadata({ plan, suiteBaseUrl, alias }) {
  const baseUrl = `${suiteBaseUrl}/test/a/${alias}`;
  return {
    postLogoutRedirectUris: [`${baseUrl}/post_logout_redirect`],
    ...(plan.logout.frontchannel
      ? { frontchannelLogoutUri: `${baseUrl}/frontchannel_logout`, frontchannelLogoutSessionRequired: true }
      : {}),
    ...(plan.logout.backchannel
      ? { backchannelLogoutUri: `${baseUrl}/backchannel_logout`, backchannelLogoutSessionRequired: true }
      : {}),
  };
}
```

- `post_logout_redirect_uris` は、どの計画でも `<alias の URL>/post_logout_redirect` にします。
- `frontchannel_logout_uri` は、Front-Channel Logout OP の計画だけで `<alias の URL>/frontchannel_logout` にし、`frontchannel_logout_session_required` を `true` にします。
- `backchannel_logout_uri` は、Back-Channel Logout OP の計画だけで `<alias の URL>/backchannel_logout` にし、`backchannel_logout_session_required` を `true` にします。

この値は、Suite のモジュールの説明と OIDF の案内のページが、静的なクライアントに登録するよう挙げている値です。
フロントチャネルとバックチャネルの URI を、その方式を確かめる計画だけで登録するのは、計画が確かめない通知を OP に送らせないためです。
サンプルの OP は、3 つの機能をすべて有効にして生成する予定なので（[CLI で選べるログアウトの機能を分ける](../cli-features/)）、URI を登録したクライアントには、その方式の通知が送られます。

メンバーの名前（`postLogoutRedirectUris`、`frontchannelLogoutUri` など）は、問い 3 の案 A で `RegisteredClient` に足すメンバーの名前です（ケース [ログアウトのメタデータの置き場所](../logout-client-metadata/client-metadata-location/)）。
`createStaticClient()` が、この値をクライアントにそのまま足し、クライアントは `OIDC_CLIENTS_JSON` で OP に渡ります。

```js title="tests/conformance/scripts/create-op-config.mjs（createStaticClient() の抜粋）"
  const client = {
    clientId,
    // A public client has no clientSecret.
    ...(clientSecret === undefined ? {} : { clientSecret }),
    redirectUris,
    clientType,
    grantTypes,
    tokenEndpointAuthMethods: [tokenEndpointAuthMethod],
    responseTypes,
    // The logout metadata of a client of a logout plan (createLogoutMetadata()).
    ...(logout ?? {}),
  };
```

### post_logout_redirect_uri を別のファイルと環境変数で渡す部分を消す（予定）

コミット 3982f15 の時点の OP は、登録された `post_logout_redirect_uri` を、クライアントではなく `rpInitiatedLogoutConfig.postLogoutRedirectUris` から読みます。
サンプル `hono-cloudflare` は、その値を環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` から入れます。
そこでハーネスは、クライアントごとの値を `post-logout-redirect-uris.json` に書き、`run-op.sh` と `docker-compose.yml` を通して、その環境変数で OP に渡しています。

```js title="tests/conformance/scripts/create-op-config.mjs（createOpConformanceArtifacts() と writeOpConformanceArtifacts() の抜粋）"
    postLogoutRedirectUris:
      logout === undefined
        ? {}
        : Object.fromEntries(plan.clients.map((client) => [client.clientId, logout.postLogoutRedirectUris])),

// …

  const postLogoutRedirectUrisPath = join(outDir, 'post-logout-redirect-uris.json');

// …

  await writeJsonFile(postLogoutRedirectUrisPath, artifacts.postLogoutRedirectUris);
```

```bash title="tests/conformance/scripts/run-op.sh（抜粋）"
# RP-Initiated Logout 1.0 §3: the post_logout_redirect_uri values of the static
# clients of a logout plan ({} for the other plans), which hono-cloudflare reads
# from OIDC_POST_LOGOUT_REDIRECT_URIS_JSON.
export OIDC_POST_LOGOUT_REDIRECT_URIS_JSON
OIDC_POST_LOGOUT_REDIRECT_URIS_JSON="$(tr -d '\n' < "${GENERATED_DIR}/post-logout-redirect-uris.json")"
```

```yaml title="tests/conformance/docker-compose.yml（op の environment の抜粋）"
      # RP-Initiated Logout 1.0 §3: the post_logout_redirect_uri values of the
      # static clients of a logout plan (run-op.sh), {} for the other plans.
      OIDC_POST_LOGOUT_REDIRECT_URIS_JSON: ${OIDC_POST_LOGOUT_REDIRECT_URIS_JSON:-}
```

問い 3 は、案 A に決まりました。
5 つのログアウトのメタデータはクライアントのメンバーになり、いまの設定と環境変数は消えます。
静的なクライアントは、前の手順で、すでに `postLogoutRedirectUris` を持っています。
そのため、上の 3 か所は要らなくなり、消す予定です。
いま、OP の変更と一緒に、別の作業で進めています。
設定と環境変数を、サンプル、E2E、ドキュメントなどから消す手順は、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) の「いまの設定と環境変数を消す」にあります。

### ブラウザの自動操作で、ログアウトの画面を進める

Suite は、OP の画面を、Suite の中のブラウザ（HtmlUnit）で開きます。
Suite の設定の `browser` に URL と合う項目があれば、ブラウザはその項目の手順を自動で進めます。
合う項目が無ければ、Suite は URL を人に示し、人が開くのを待ちます。
これまでの `browser` は、認可リクエストから先の画面（ログインと同意）の項目だけでした。
ログアウトの計画には、OP の `/logout` から先の画面の項目を足します。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
/**
 * The browser automation from the end session endpoint of the OP
 * (/logout of the rp-initiated-logout feature) on.
 *
 * Without screenshot, the browser confirms the logout where the OP asks
 * (the confirmation screen posts to /logout/approve), then waits up to 10
 * seconds for the post_logout_redirect_uri of the suite: the OP redirects at
 * once, or after the page that renders the frontchannel_logout_uri of the
 * logged-in clients in iframes has run its script. The click is optional, so
 * a page without the button (the OP redirected, or that page is showing) is
 * not an error.
 *
 * With screenshot, the browser waits for the text of that screen
 * (LOGOUT_SCREEN_TEXTS) and hands the page to the placeholder of the module
 * (update-image-placeholder of BrowserControl in the conformance suite). For
 * loggedOut it confirms the logout first where the OP asks.
 */
function createLogoutBrowserAutomation({ opIssuer, suiteBaseUrl, screenshot }) {
  const confirm = {
    task: 'Confirm logout',
    optional: true,
    match: `${opIssuer}/logout*`,
    commands: [['click', 'css', 'button[type="submit"]', 'optional']],
  };
  if (screenshot === 'confirm') {
    return {
      match: `${opIssuer}/logout*`,
      tasks: [
        {
          task: 'Expect the logout confirmation',
          match: `${opIssuer}/logout*`,
          commands: [['wait', 'xpath', '//*', 10, LOGOUT_SCREEN_TEXTS.confirm, 'update-image-placeholder']],
        },
      ],
    };
  }
  if (screenshot === 'loggedOut') {
    return {
      match: `${opIssuer}/logout*`,
      tasks: [
        confirm,
        {
          task: 'Expect the logged-out screen',
          match: `${opIssuer}/logout*`,
          commands: [['wait', 'xpath', '//*', 10, LOGOUT_SCREEN_TEXTS.loggedOut, 'update-image-placeholder']],
        },
      ],
    };
  }
  return {
    match: `${opIssuer}/logout*`,
    tasks: [
      confirm,
      {
        task: 'Wait for the post_logout_redirect_uri',
        commands: [['wait', 'match', `^${escapeRegExp(suiteBaseUrl)}/test/.*/post_logout_redirect`, 10]],
      },
      {
        task: 'Verify Complete',
        match: `${suiteBaseUrl}/test/*/post_logout_redirect*`,
      },
    ],
  };
}
```

スクリーンショットを求めないモジュールでは、既定の手順（関数の最後の `return`）が使われます。
ブラウザは、`/logout` の画面に送信のボタンがあれば押し、Suite の `post_logout_redirect_uri` へ移るのを 10 秒まで待ちます。
ボタンを押す手順は省けるので、OP がすぐにリダイレクトしたときも、フロントチャネルの iframe を開く画面を出したときも、同じ手順で進みます。
そのため、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は、iframe を開く画面に送信のボタンを置きません。

RP-Initiated Logout OP の計画の 8 つのモジュールは、OP の画面のスクリーンショットを求めます。
モジュールごとに、待つ画面を次の表で決めています。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
const RP_INITIATED_LOGOUT_SCREENSHOTS = {
  'oidcc-rp-initiated-logout-bad-post-logout-redirect-uri': 'confirm',
  'oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri': 'confirm',
  'oidcc-rp-initiated-logout-modified-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-bad-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-no-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-no-params': 'loggedOut',
  'oidcc-rp-initiated-logout-no-post-logout-redirect-uri': 'loggedOut',
  'oidcc-rp-initiated-logout-only-state': 'loggedOut',
};

/**
 * The texts the default views of the logout screens show (views.tsx of the
 * rp-initiated-logout feature), which the browser automation waits for.
 */
const LOGOUT_SCREEN_TEXTS = {
  confirm: 'Do you want to log out of the OpenID Provider\\?',
  loggedOut: 'You have been logged out\\.',
};
```

- `confirm` の 5 つのモジュールでは、ブラウザは、ログアウトしてよいかを確かめる画面の文言を 10 秒まで待ちます。登録されていない `post_logout_redirect_uri` を送る 2 つのモジュールで確かめる画面を出すことは、ケース [登録されていない post_logout_redirect_uri が送られたとき](../unregistered-post-logout-redirect/confirm-unregistered-uri/) で決まりました。残りの 3 つは、`id_token_hint` が無いか、OP が発行したものでないモジュールで、いまの OP も確かめる画面を出します。
- `loggedOut` の 3 つのモジュールでは、ブラウザは、確かめる画面が出ればボタンを押し、ログアウトした画面の文言を 10 秒まで待ちます。

文言が見つかると、`update-image-placeholder` の命令で、Suite のモジュールが待つスクリーンショットの代わりに、その画面の HTML が渡されます。
モジュールは人を待たずに REVIEW で終わり、Suite の `run-test-plan.py` は REVIEW を失敗に数えません。
これで、8 つのモジュールも CI で走ります。
自動操作は、OP の既定の画面（`rp-initiated-logout` の機能の `views.tsx`）の文言を待つので、その文言を変えるときは `LOGOUT_SCREEN_TEXTS` も直します。

モジュールごとの手順は、Suite の設定の `override` に入ります。
`override` は、名指したモジュールの設定を置き換えるので、認可リクエストから先の項目も一緒に入れます（`createBrowserAutomation()`）。

```js title="tests/conformance/scripts/create-op-config.mjs（createModuleOverrides() の抜粋）"
      // The modules of a logout plan that want a screenshot of the screen the
      // OP shows at its end session endpoint (RP_INITIATED_LOGOUT_SCREENSHOTS).
      ...screenshots.map(([module, screen]) => [
        module,
        { browser: createBrowserAutomation({ opIssuer, suiteBaseUrl, logout: true, logoutScreenshot: screen }) },
      ]),
```

採らなかったのは、Basic OP の計画などと同じに、8 つのモジュールを `manualReviewModules` に挙げ、CI では `CONFORMANCE_SKIP_MANUAL_REVIEW=1` で外す形です。
この形では、登録されていない `post_logout_redirect_uri` で OP が確かめる画面を出すことを、CI が確かめなくなります。
2026-12-15 の手元の実行で落ちたのは、その 2 つのモジュールでした。

### Session OP の計画で、Suite のセッションを確かめるページを待つ

`oidcc-session-management-rp-initiated-logout` は、ブラウザを Suite の `session_verify` のページへ送り、ログアウトの後に `second_session_verify` のページへ送ります。
どちらのページも、OP の `check_session_iframe` と Suite の iframe を埋め込んでいます。
Suite の iframe が OP の iframe にセッションの状態を尋ね、答えを付けてブラウザを `session_result` へ移します。
ハーネスは、Session OP の計画にだけ、このページの項目を足します。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
function createSessionCheckBrowserAutomation({ suiteBaseUrl }) {
  return {
    match: `${suiteBaseUrl}/test/*session_verify*`,
    tasks: [
      {
        task: 'Wait for the answer of the check_session_iframe',
        commands: [['wait', 'match', `^${escapeRegExp(suiteBaseUrl)}/test/.*session_result`, 10]],
      },
      {
        task: 'Verify Complete',
        match: `${suiteBaseUrl}/test/*session_result*`,
      },
    ],
  };
}
```

ブラウザは、`session_result` へ移るのを 10 秒まで待つだけです。
ほかは、2 つの iframe のスクリプトが進めます。
この項目が無いと、`session_verify` の URL は人に示され、モジュールは人を待ちます。

この項目は、まだ一度も走らせていません。
OP に `check_session_iframe` が無く、それを足すかどうかは問い 9 の答えを待っているからです。
問い 9 の案と、OP のブラウザ状態をどこに置くかは、[check_session_iframe と session_state を出す](../session-management/) と、そのケース [OP のブラウザ状態の置き場所](../session-management/browser-state-cookie/) にあります。

OP を実装しても、この計画が通るとは限りません。
Suite 自身の CI は、Session OP の計画を走らせず、走らせていないモジュールを示す一覧からも、Session Management のモジュールを外しています。

```python title="conformance-suite の scripts/run-test-plan.py（抜粋）"
        if re.match(r'(oidcc-session-management-.*)', m):
            # The browser automation currently doesn't seem to work for the iframes/js these tests use
            untested_test_modules.remove(m)
            continue
```

また、この計画は、サードパーティのクッキーを拒むブラウザで動くかを確かめません。
Suite の HtmlUnit（5.6.0）は、`document.cookie` から HttpOnly のクッキーだけを除き、SameSite やサードパーティのクッキーの扱いでは除きません。
そのため、OP と Suite のサイトが違っても、OP の iframe は HttpOnly でないクッキーを読めます。
モジュールは、ログアウトの前の答えが `unchanged`、後の答えが `changed` でなければ失敗にします。
出し直した問い 9 の案 A では、iframe がクッキーを読めないときに `error` を返しますが、HtmlUnit ではその道を通りません。
計画に通っても、既定でサードパーティのクッキーを拒むブラウザで動くことにはなりません。
モジュールの説明も、ブラウザによっては動かないと書いています（"Please note that this test may not work in some browsers."）。

### 実行のスクリプトで、計画の行を Suite に渡す

`run-op.sh` は、計画ごとに OP の起動の設定を決めます。
4 つのログアウトの計画では、PKCE なしの認可コードフローを許します。
code を返す `response_type` のモジュールは、Basic OP の計画と同じに、PKCE なしで code を引き換えるからです。
`CONFORMANCE_RESPONSE_TYPES` は、設定を作るスクリプトへそのまま渡します。

```bash title="tests/conformance/scripts/run-op.sh（抜粋）"
  rp-initiated-logout|session-management|frontchannel-logout|backchannel-logout)
    # The logout plans run for every response type of the OP, and exchange
    # the code of those that return one without PKCE (README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;

# …

CONFORMANCE_PLAN="${PLAN}" \
CONFORMANCE_ALIAS="${CONFORMANCE_ALIAS:-maronn-${PLAN}-op}" \
CONFORMANCE_OP_ISSUER="${CONFORMANCE_OP_ISSUER}" \
CONFORMANCE_SUITE_BASE_URL="${CONFORMANCE_SUITE_BASE_URL}" \
CONFORMANCE_SAMPLE_APP="${SAMPLE_APP}" \
CONFORMANCE_OUT_DIR="${GENERATED_DIR}" \
CONFORMANCE_RESPONSE_TYPES="${CONFORMANCE_RESPONSE_TYPES:-}" \
pnpm --filter @maronn-openid-connect/conformance generate
```

Suite の `run-test-plan.py` は、`<計画> <設定のファイル>` の組を並べて受け取ります。
これまでの `run-suite-runner.sh` は、1 つの組だけを渡していました。
ログアウトの計画では、`test-plan.txt` の行ごとに、同じ設定のファイルと組にして渡します。

```bash title="tests/conformance/scripts/run-suite-runner.sh（抜粋）"
# One <plan> <configuration> pair for each line of the test plan: a logout plan
# has a line for each response type it runs with (create-op-config.mjs), and
# every line uses the configuration of the run.
plan_arguments=()
while IFS= read -r plan; do
  if [[ -n "${plan}" ]]; then
    plan_arguments+=("${plan}" "${CONFIG_PATH}")
  fi
done <<< "${TEST_PLAN}"

python scripts/run-test-plan.py \
  --export-dir "${RESULTS_DIR}" \
  --no-parallel \
  --expected-skips-file "${EXPECTED_SKIPS_PATH}" \
  "${plan_arguments[@]}"
```

`response_type=code id_token` のように空白を含む行も、1 つの引数として渡ります。
Suite の計画の文字列の読み取り（`scripts/test_plan_parser.py`）は、値に空白を許しています。
`--no-parallel` なので、6 つの計画は 1 つずつ順に走ります。

計画の行は、ほかの計画と同じに、環境変数 `CONFORMANCE_TEST_PLAN` で `docker compose` の runner のサービスへ渡します。
`run-op.sh` は、人が `CONFORMANCE_TEST_PLAN` を書いて実行したときはその値を使うので、渡し方を変えずに、その使い方を残しました。
採らなかったのは、runner が `test-plan.txt` を直接読む形です。
改行を含む値を環境変数で渡さずに済みますが、`CONFORMANCE_TEST_PLAN` で計画を書き換える使い方とは別の道になります。
改行を含む値が `docker compose` を通って runner に届くかは、まだ確かめていません。

### ワークフローとコマンドに 4 つの計画を足し、hono-cloudflare だけで走らせる

4 つの計画を、手動の実行で選べるようにし、`run-conformance` のラベルを付けた PR の CI でも走らせます。

```diff lang="yaml" title=".github/workflows/conformance.yml（コミット 3982f15 の差分の抜粋）"
-        description: "Certification plan to run (fapi2 runs on hono-cloudflare only)"
+        description: "Certification plan to run (fapi2 and the logout plans run on hono-cloudflare only)"
@@
           - fapi2
+          - rp-initiated-logout
+          - session-management
+          - frontchannel-logout
+          - backchannel-logout
@@
-        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config","formpost-basic","formpost-implicit","formpost-hybrid","fapi2"]') }}
+        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config","formpost-basic","formpost-implicit","formpost-hybrid","fapi2","rp-initiated-logout","session-management","frontchannel-logout","backchannel-logout"]') }}
```

ワークフローは、計画ごとに `pnpm run conformance:<計画>-op` を実行します。
そのコマンドを、ルートの `package.json` と `tests/conformance/package.json` に足しました。

```json title="package.json（scripts の抜粋）"
        "conformance:rp-initiated-logout-op": "pnpm --filter @maronn-openid-connect/conformance rp-initiated-logout-op",
        "conformance:session-management-op": "pnpm --filter @maronn-openid-connect/conformance session-management-op",
        "conformance:frontchannel-logout-op": "pnpm --filter @maronn-openid-connect/conformance frontchannel-logout-op",
        "conformance:backchannel-logout-op": "pnpm --filter @maronn-openid-connect/conformance backchannel-logout-op",
```

CI は `CONFORMANCE_SKIP_MANUAL_REVIEW=1` で走りますが、ログアウトの計画は `manualReviewModules` が空なので、外れるモジュールはありません。
スクリーンショットを求めるモジュールも、前の手順の自動操作で走ります。

4 つの計画は、サンプル `hono-cloudflare` だけで走らせます。
`--enable rp-initiated-logout` で生成するサンプルは `hono-cloudflare` だけで、ほかの 3 つのサンプル（`express-flyio`、`fastify-flyio`、`nextjs-vercel`）の生成のコマンドには、この機能がありません。
この対応で足す 3 つの機能も、`hono-cloudflare` だけに足します（[CLI で選べるログアウトの機能を分ける](../cli-features/)）。
計画の `sampleApps` に無いサンプルを選ぶと、設定を作るスクリプトがエラーにします。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
  // The logout profiles. Each plan runs once for every response type in
  // LOGOUT_RESPONSE_TYPES (responseTypes), with the static client of
  // LOGOUT_OP_CLIENTS. Only hono-cloudflare is generated with the logout
  // features. No module waits for a person: the browser automation hands the
  // pages the modules want a screenshot of to their placeholders
  // (RP_INITIATED_LOGOUT_SCREENSHOTS).
  [
    'rp-initiated-logout',
    {
      name: 'rp-initiated-logout',
      displayName: 'RP-Initiated Logout OP',
      testPlan: RP_INITIATED_LOGOUT_OP_TEST_PLAN,
      responseTypes: LOGOUT_RESPONSE_TYPES,
      modules: RP_INITIATED_LOGOUT_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-rp-initiated-logout-op',
      clients: LOGOUT_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      logout: { screenshots: RP_INITIATED_LOGOUT_SCREENSHOTS },
    },
  ],
```

ほかの 3 つの計画も、同じ形の項目です。
違うのは、`logout` の中身（`sessionManagement: true`、`frontchannel: true`、`backchannel: true`）と、モジュールの一覧と、alias です。

バックチャネルの通知のために、`docker-compose.yml` のネットワークを変える必要はありません。
OP は、logout token を Suite の nginx（`conformance-nginx`）へ HTTPS で送ります。
OP のコンテナーは、実行ごとの CA を、すでに信頼しています。
その CA が、`conformance-nginx` の証明書を発行しています。

```yaml title="tests/conformance/docker-compose.yml（op の environment の抜粋）"
      # The CA of the run (scripts/ensure-op-tls-cert.sh), which issued the
      # certificate of conformance-nginx: Node.js trusts it for the fetches of
      # the OP, and wrangler dev passes it to workerd (Miniflare reads the same
      # variable). TLS verification stays on.
      NODE_EXTRA_CA_CERTS: /workspace/tests/conformance/.generated/certs/ca.crt
```

OP にバックチャネルの機能がまだ無いので、この送信も、まだ走らせていません。

設定を作るスクリプトのテスト（`tests/conformance/scripts/create-op-config.test.mjs` の `logout plans`）に、計画の行、`CONFORMANCE_RESPONSE_TYPES` の絞り込みとエラー、静的なクライアントのログアウトの URI、ブラウザの自動操作の項目、`run-op.sh` と `run-suite-runner.sh` の変更を確かめるテストを足しました。

### 2026-12-15 に、RP-Initiated Logout OP の計画を code で走らせた

OP を変える前に、RP-Initiated Logout OP の計画を、`CONFORMANCE_RESPONSE_TYPES=code` で手元で走らせました。
作業した環境では Docker Hub のイメージを取得できないので、`run-op.sh` と `docker-compose.yml` は使っていません。
代わりの手元のスクリプトで、MongoDB、サンプル `hono-cloudflare` の OP、runner をホストで動かし、Suite のサーバー、その nginx、OP の前の TLS 終端を、ホストのネットワークのコンテナーで動かしました。
設定は `create-op-config.mjs` で作り、計画は `run-suite-runner.sh` で走らせました。
走らせたのは、コミット 3982f15 の少し前の、作業中のハーネスです。

| モジュール | 結果 |
| --- | --- |
| `oidcc-rp-initiated-logout-discovery-endpoint-verification` | PASSED |
| `oidcc-rp-initiated-logout` | PASSED |
| `oidcc-rp-initiated-logout-no-state` | PASSED |
| `oidcc-rp-initiated-logout-bad-post-logout-redirect-uri` | FAILED |
| `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri` | FAILED |
| `oidcc-rp-initiated-logout-modified-id-token-hint` | REVIEW |
| `oidcc-rp-initiated-logout-no-id-token-hint` | REVIEW |
| `oidcc-rp-initiated-logout-no-params` | REVIEW |
| `oidcc-rp-initiated-logout-no-post-logout-redirect-uri` | REVIEW |
| `oidcc-rp-initiated-logout-only-state` | REVIEW |
| `oidcc-rp-initiated-logout-bad-id-token-hint` | REVIEW |

落ちた 2 つのモジュールでは、ブラウザが確かめる画面の文言を 10 秒待っても見つけられず、モジュールが中断しました。
Suite の記録に残った画面の HTML は、`You have been logged out.` のログアウトした画面でした。
いまの OP は、登録されていない `post_logout_redirect_uri` が送られても、`id_token_hint` が正しければ、確かめずにログアウトするからです。
この振る舞いは、[登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) で直します。
REVIEW の 6 つは、自動操作が画面の文言を見つけ、Suite に渡して終わりました。

### まだ確かめていないことと、まだしていないこと

確かめていないことは次のとおりです。

- `run-op.sh` と `docker-compose.yml` を通した実行。改行を含む `CONFORMANCE_TEST_PLAN` が runner に届くかも、まだ確かめていません。
- CI での実行と、1 つの計画が 40 分に収まるか。
- RP-Initiated Logout OP の計画の、`code` のほかの 5 つの `response_type`。
- Session OP、Front-Channel Logout OP、Back-Channel Logout OP の計画。OP に機能が無いので、まだ走らせていません。
- スクリーンショットの代わりに Suite に残る画面の HTML で、認定に出せるか。

まだしていないことは次のとおりです。

- `post-logout-redirect-uris.json` と `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` を消すこと（上の「post_logout_redirect_uri を別のファイルと環境変数で渡す部分を消す（予定）」）。
- `tests/conformance/README.md` に、ログアウトの計画の節を書くこと。`run-op.sh` のコメントは README を指していますが、README にはまだ節がありません。計画の文字列、6 つの `response_type`、静的なクライアントのログアウトの URI、スクリーンショットの扱い、HtmlUnit の制約を書く予定です。

## 検討事項

この方針の下にケースはありません。
この方針が変えるのは、適合性テストのハーネス、ワークフロー、コマンドだけで、OP の振る舞いを変えないからです。
計画が確かめる OP の振る舞いは、ほかの実装方針のケースが決めます。
たとえば、登録されていない `post_logout_redirect_uri` で確かめる画面を出すことは、ケース [登録されていない post_logout_redirect_uri が送られたとき](../unregistered-post-logout-redirect/confirm-unregistered-uri/) が決めました。
このページの形が変わるのは、問い 9 の答えで Session OP の計画を外すときです。
計画の組み方や確かめていない範囲に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
このページに書いたことは、どれも合意として記録していません。

## 経緯

- このブランチのコミット 3982f15 で、4 つの計画を走らせる準備を、`tests/conformance`、`.github/workflows/conformance.yml`、ルートの `package.json` に足した。PR はまだない。
- 2026-12-15 に、OP を変える前のサンプル `hono-cloudflare` で、RP-Initiated Logout OP の計画を `response_type=code` で手元で走らせた。登録されていない `post_logout_redirect_uri` を送る 2 つのモジュールが落ちた。
- 問い 3 が案 A に決まったので、`post-logout-redirect-uris.json` と `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` を消すことにした。まだ消していない。
