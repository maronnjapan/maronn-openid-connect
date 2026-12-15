---
title: "バックチャネルでログアウトを知らせる"
description: backchannel-logout の機能に、ディスカバリの値と、セッションを終えたときにクライアントごとにログアウトトークンを署名して backchannel_logout_uri へ並べて POST する処理を置き、logout エンドポイントからは base の endBrowserSession() が呼ぶ session.ended のフックでつないだ実装。
status: implemented
focus: [ backchannel, discovery ]
prs: [320]
---

## このページを読む目的

Back-Channel Logout 1.0 を、`backchannel-logout` の機能のどのファイルに、どう実装したかを、コードで確かめるためのページです。
OP は、ログアウトのエンドポイントでセッションを終えたときに、そのセッションでログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、署名したログアウトトークンを POST します。
計画から変えたところは「判断してほしいこと」に挙げ、変えた理由は「実装」の各手順に書きました。
読んだ後は、下の「検討事項」の 4 つのケースへ進んでください。
その次の実装方針は、同じ場面で iframe を開く [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) です。

## 判断してほしいこと

- 機能のディレクトリに、設定（`config.ts`）、メタデータを読む関数と送る先の規則（`client-metadata.ts`）、claim の組み立て（`logout-token-claims.ts`）、トークンの署名（`logout-token.ts`）、リクエストの本文と応答の判定（`logout-request.ts`）、送信（`delivery.ts`）、機能の定義（`feature.ts`）を分けて置いた形でよいか。
- claim を同じ機能の `logout-token-claims.ts` の `buildLogoutTokenClaims()` で組み立て、署名を core の `buildJoseHeader()` と `signJwt()` でする形でよいか。core にログアウトトークンの関数を足す形は採っていません。`buildLogoutTokenClaims()` は、最初は `@maronn-openid-connect/experimental` に置いていました。ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) で人が選んだ案 A に合わせて、この機能のディレクトリへ移しました。
- 送る処理を、機能の `session.ended` のフックから呼び、ログアウトのエンドポイントのステップに直接書かない形でよいか。
- 送る先の確かめ方に、core の `validateClientJwksUri()` と OP の設定 `allowInsecureClientJwksUri` をそのまま使う形でよいか。設定の名前は `jwks_uri` を指していて、開発用に有効にすると、`jwks_uri` と `backchannel_logout_uri` の制限が一緒に外れます。
- 待つ時間とトークンの有効期限を、機能の設定 `backchannelLogoutConfig` に置いた形でよいか。
- 計画と違う、次の 3 点でよいか。
  - `sid` を、この機能の中で計算せず、base の `endBrowserSession()` が計算して `session.ended` に渡す値を使います。
  - 署名の鍵を選ぶ処理を `selectLogoutTokenSigningKey()` に分け、トークンエンドポイントと同じく、設定の `requiredResponseSigningAlg` とクライアントの `alg` が食い違うときにも投げるようにしました。
  - クライアントごとの失敗を、`Promise.allSettled()` の結果からまとめて読まず、クライアントごとの `try` で受けます。ログには、分かれば宛先のホストも書きます。

OP の振る舞いは、4 つのケースで決めました。

- 必ず入れる claim、入れない claim、署名の鍵は、[ログアウトトークンの claim と署名](./logout-token-claims/) で、仕様が決めていると見立てて実装しました。その読み方でよいかを確かめてください。
- ヘッダーの `typ`、有効期限、`sub` と `sid` は、[ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で決めました。2026-12-15 に会話で問い 7 として尋ね、人が選んだ案 A のとおりに実装しました。
- 並べて送ること、待つ時間、失敗したときの扱い、送る先の規則は、[ログアウトリクエストの送り方](./logout-request-delivery/) で決めました。同じ問い 7 で人が選んだ案 A のとおりに実装しました。
- ディスカバリに載せる値は、[バックチャネルの discovery の値](./backchannel-discovery/) で、仕様が決めていると見立てて実装しました。その読み方でよいかを確かめてください。

`backchannel_logout_uri` を登録するときの規則は、このページではなく [登録するログアウトの URI を確かめる](../logout-client-metadata/logout-uri-validation/) が決めています。
登録のときには送る先の規則を当てないので、機密クライアントが `http` の URI や私設のアドレスの URI を登録すると、登録は通り、OP はそこへ送りません。
登録のときにも送る先の規則を当てるかは、そのケースで人に尋ねたままです。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は、「RP の backchannel_logout_uri へ logout token を POST する」です。
「セッションを終える」の後にあり、「post_logout_redirect_uri へ戻すか、ログアウトした画面を出す」の前にあります。
OP は、この箱の送信が終わってから、エンドユーザーを RP へ戻すか、ログアウトした画面を出します。
この箱は、この対応で足しました。

2 つ目は、「ディスカバリで、ログアウトの方式を知らせる」です。
`backchannel-logout` の機能を有効にした OP は、ここに、バックチャネルのログアウトに対応することと、`sid` を渡せることを載せます。

手前のページで、次のことが済んでいます。

- [CLI で選べるログアウトの機能を分ける](../cli-features/) は、この機能を、`rp-initiated-logout` を前提にする拡張機能として registry と `features/enabled.ts` に足し、`Feature` に `session` のフックを足しました。
- [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) は、`backchannel_logout_uri` を、この機能の `config.ts` が `RegisteredClient` に足すメンバーにし、それを読む `backchannelLogoutUriOf()` と、動的クライアント登録で受け付けるステップ `registerBackchannelLogoutMetadata()` を置きました。
- [ID Token に sid を入れる](../session-id/) は、セッション ID から `sid` を作る `sessionIdClaimOf()` を足し、ID Token に入れました。ログアウトトークンの `sid` も、同じ関数で作った値です。
- [セッションにログインしたクライアントを記録する](../logged-in-clients/) は、セッションごとにログインしたクライアントを記録し、ログアウトのエンドポイントがセッションを終えたときに、base の `endBrowserSession()` から機能の `session.ended` を呼ぶようにしました。渡す値は、セッション ID、`sid`、エンドユーザー、記録したクライアントです。

後には、次のページが続きます。

- 次の [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は、同じ `session.ended` から、RP のログアウトの URI を返し、ログアウトの画面に iframe で並べます。
- [check_session_iframe と session_state を出す](../session-management/) は、通知を送らずに、RP が OP の iframe にセッションの変化を尋ねる仕組みを足します。
- [ログアウトの認定計画を手元と CI で走らせる](../conformance/) は、Back-Channel OP の認定計画を走らせ、このページの振る舞いを確かめます。

## 実装

ヘッダーの `typ`、有効期限、`sub` と `sid` の入れ方は、ケース [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で、2026-12-15 に人が選んだ案 A の形です。
送り方と送る先の規則は、ケース [ログアウトリクエストの送り方](./logout-request-delivery/) で、同じ日に人が選んだ案 A の形です。

以下の apps/hono のファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/backchannel-logout/` にも、同じ内容で置きました。
2 つの木のファイルの違いが、import の `.js` の拡張子だけであることを、ファイルを比べて確かめました。
この機能はエンドポイントを持たないので、Next.js のルートは足していません。

### 機能の定義を置いた

機能の定義は、ディスカバリの値と、`session` のフックだけを持ちます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/feature.ts"
import { defineFeature } from '../feature.js';
import './config.js';
import { notifyBackchannelLogout } from './delivery.js';

/**
 * OpenID Connect Back-Channel Logout 1.0: when the end session endpoint of
 * rp-initiated-logout ends a browser session, the OP POSTs a Logout Token to
 * the backchannel_logout_uri of every client that logged in with that session
 * (delivery.ts). The ID Tokens of a browser session carry the sid the Logout
 * Tokens carry. Settings and the client metadata are in config.ts. The feature
 * serves no endpoint of its own.
 */
export const backchannelLogout = defineFeature({
  id: 'backchannel-logout',
  // Back-Channel Logout 1.0 §2.1 metadata. The ID Tokens carry sid too (§2.1, OIDC Discovery 1.0 §3 claims_supported).
  discovery: () => ({
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    // Back-Channel Logout 1.0 §2.1 / §2.3: sid in the ID Tokens, and the clients each session logged into.
    identifiesSessions: true,
    // Back-Channel Logout 1.0 §2.5: the Logout Tokens are sent before the logout endpoint answers; the browser gets nothing.
    ended: async (deps, input) => {
      await notifyBackchannelLogout(deps, input);
      return {};
    },
  },
});
```

`discovery` が返す値は、ディスカバリのエンドポイントが `discoveryOf()` で OP の項目に重ねます。
`claims_supported` は配列なので、OP がもともと載せる claim に `sid` がつながります。
ハイブリッドフローの機能が `claims_supported: ['c_hash']` を足すのと同じ形です。
`import './config.js'` は、ほかの機能の `feature.ts` と同じく、設定と `RegisteredClient` に足すメンバーを持つ `config.ts` を読み込む行です。

`session.identifiesSessions` を `true` にすると、[ID Token に sid を入れる](../session-id/) の実装で、OP が発行する ID Token に `sid` が入り、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の実装で、セッションにクライアントが記録されます。
`session.ended` は、ログアウトトークンを送り終えてから、空のオブジェクトを返します。
バックチャネルは、ブラウザに Cookie も iframe も足さないからです。

送る処理を、ログアウトのエンドポイントのステップ（`rp-initiated-logout` の `process-end-session-request.ts` と `approve-logout.ts`）に直接書く形は、採りませんでした。
機能のファイルは、ほかの機能のファイルを import できません（import の境界の lint）。
ステップから `backchannel-logout` の関数を呼ぶには、`rp-initiated-logout` の機能が `backchannel-logout` を import することになります。
フックで呼ぶ形を選んだ理由は、[CLI で選べるログアウトの機能を分ける](../cli-features/) の「共通の部分を base に置き、フックでつなぐ」に書かれています。

### 設定を置いた

機能の `config.ts` には、2 つのものを置きました。
1 つは、`RegisteredClient` に足す `backchannelLogoutUri` と `backchannelLogoutSessionRequired` のメンバーで、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) がその形を示しています。
もう 1 つは、この機能の設定です。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/config.ts（先頭から backchannelLogoutConfig まで）"
/**
 * The settings of Back-Channel Logout and its client metadata, added to
 * RegisteredClient (config.ts).
 *
 * Read by the signing of the Logout Tokens (logout-token.ts) and their
 * delivery (delivery.ts):
 *
 * - logoutTokenExpiresIn: the seconds after its iat a Logout Token expires
 *   (its exp claim). Back-Channel Logout 1.0 §2.4 recommends a short
 *   lifetime: the RP receives it at once, and only replays need a later exp.
 * - requestTimeoutMs: how long the OP waits for one RP to answer a logout
 *   request before it gives up on that request. The requests are sent in
 *   parallel, so the logout endpoint answers after about this long at most.
 *
 * A client registers the URI the OP POSTs its Logout Tokens to in
 * backchannelLogoutUri below, or as backchannel_logout_uri through POST
 * /register (dynamic-client-registration,
 * steps/validate-backchannel-logout-metadata.ts). backchannelLogoutUriOf()
 * (client-metadata.ts) reads either.
 */
import { shared } from '../../shared.js';

export const backchannelLogoutConfig = shared('backchannelLogoutConfig', () => ({
  logoutTokenExpiresIn: 120,
  requestTimeoutMs: 5000,
}));
```

`shared()` は、値をプロセスで一つにする共有の層の関数です。
Next.js は同じモジュールを層ごとに読み込むので、起動のときにアプリが書き換えた設定を、リクエストの処理から読めるようにするために使います。
前提にする `rp-initiated-logout` の機能も、設定を `shared()` の値（`rpInitiatedLogoutConfig`）に置いています。

DPoP の機能のように、`ProviderConfig` にメンバーを足す形もあります。
その形では、OP の設定の型と既定値を組み立てる処理に、この機能の項目が加わります。
この機能の 2 つの値は、ログアウトトークンを作る処理と送る処理だけが読むので、機能の中の値にしました。

`backchannelLogoutSessionRequired` は、どの処理も読みません。
ケース [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で選ばれた案 A では、どのクライアントにも `sid` を送るからです。

### claim は純関数で組み立てる

ログアウトトークンの claim を組み立てる関数は、`logout-token-claims.ts` にあります。
この関数は、この対応の準備で `packages/experimental` に置き、テストと一緒にコミットしていました。
その後、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) で人が選んだ案 A に合わせて、コードを変えずに、この機能のディレクトリへ移しました。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.ts（buildLogoutTokenClaims）"
export function buildLogoutTokenClaims(options: {
  issuer: string;
  clientId: string;
  subject?: string;
  sessionId?: string;
  issuedAt: number;
  expiresIn: number;
  jti: string;
}): LogoutTokenClaims {
  const { issuer, clientId, subject, sessionId, issuedAt, expiresIn, jti } = options;
  if (subject === undefined && sessionId === undefined) {
    throw new TypeError('A Logout Token needs a sub or a sid claim');
  }
  return {
    iss: issuer,
    aud: clientId,
    iat: issuedAt,
    exp: issuedAt + expiresIn,
    jti,
    events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
    ...(subject === undefined ? {} : { sub: subject }),
    ...(sessionId === undefined ? {} : { sid: sessionId }),
  };
}
```

この関数は、必須の claim と `events` をいつも入れ、`sub` と `sid` は渡されたものだけを入れ、どちらも無ければ `TypeError` を投げます。
`nonce` を入れる道はありません。
本文を作る `buildLogoutRequestBody()` と、RP の応答を判定する `isSuccessfulLogoutResponse()` は、`logout-request.ts` に置きました。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/logout-request.ts（buildLogoutRequestBody と isSuccessfulLogoutResponse）"
export function buildLogoutRequestBody(logoutToken: string): string {
  return new URLSearchParams({ logout_token: logoutToken }).toString();
}

export function isSuccessfulLogoutResponse(status: number): boolean {
  return status === 200 || status === 204;
}
```

`packages/experimental` では、この 3 つの関数は 1 つのファイル（`logout-token.ts`）にありました。
機能のディレクトリには、署名をする `logout-token.ts` がもうあるので、claim の部分と、本文と応答の部分の 2 つのファイルに分けて移しました。
claim の組み立てと判定を、鍵にもネットワークにも触れない純関数にしたのは、仕様の解釈を、署名と送信のコードと分けてテストするためです。
署名と送信は、鍵とネットワークを使うので、`logout-token.ts` と `delivery.ts` に置きました。

### 署名の鍵を、ID Token と同じ規則で選ぶ

`selectLogoutTokenSigningKey()` は、そのクライアントの ID Token を署名する鍵を、ログアウトトークンの署名鍵として選びます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.ts（selectLogoutTokenSigningKey）"
/**
 * クライアントの ID トークンを署名する鍵を、ログアウトトークンの署名鍵として返す。
 *
 * トークンエンドポイントの `selectTokenSigningKeys()`（`select-signing-keys` のステップ）が ID トークンの鍵を選ぶのと同じ規則で選ぶ。
 * クライアントが `id_token_signed_response_alg` に登録した `alg` の鍵を、ID トークンの署名鍵（`idTokenSigningKeys`）の先頭から選ぶ。
 * 登録がなければ、設定の `requiredResponseSigningAlg` の `alg` を、それもなければ RS256 を使う。
 * 設定の `requiredResponseSigningAlg` とクライアントの `alg` が食い違うときは、トークンエンドポイントがそのクライアントに ID トークンを発行しないので、`Error` を投げる。
 * その `alg` の鍵がないときも `Error` を投げる（core の `selectSigningKeyByAlg()`）。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.4
 * @spec OIDC Dynamic Client Registration 1.0 §2
 * @throws {Error} 設定の `requiredResponseSigningAlg` とクライアントの `alg` が食い違うとき、またはその `alg` の鍵がないとき
 */
export function selectLogoutTokenSigningKey(
  deps: Pick<ProviderDependencies, 'config' | 'idTokenSigningKeys'>,
  client: RegisteredClient,
): SigningKey {
  const required = deps.config.requiredResponseSigningAlg;
  const alg = client.idTokenSignedResponseAlg ?? required;
  if (required !== undefined && required !== alg) {
    throw new Error(`The client registered the ID Token signing alg ${alg ?? 'RS256'}, not ${required}`);
  }
  return selectSigningKeyByAlg(deps.idTokenSigningKeys, alg);
}
```

トークンエンドポイントは、ID Token の鍵を次の行で選んでいます。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/select-signing-keys.ts（selectTokenSigningKeys の抜粋）"
  const required = deps.config?.requiredResponseSigningAlg;
  const requestedIdTokenAlg = registeredClient?.idTokenSignedResponseAlg ?? required;
  let idTokenSigningKey: SigningKey;
  try {
    if (required && required !== requestedIdTokenAlg) throw new Error('Unsupported ID Token signing algorithm');
    idTokenSigningKey = selectSigningKeyByAlg(idTokenSigningKeys, requestedIdTokenAlg);
```

core の `selectSigningKeyByAlg()` は、`alg` が渡されなければ RS256 を使い、`alg` の合う鍵を配列の先頭から選び、無ければ投げます。
2 つの関数は同じ順で同じ判定をするので、ログアウトトークンは、そのクライアントに発行する ID Token と同じ鍵で署名されます。

計画では、この選び方を `notifyBackchannelLogout()` の中に書き、`requiredResponseSigningAlg` とクライアントの `alg` の食い違いを確かめない予定でした。
その形では、トークンエンドポイントが ID Token を発行しないクライアントにも、`requiredResponseSigningAlg` ではない `alg` で署名したログアウトトークンを送ることになります。
そこで、トークンエンドポイントと同じ判定を持つ関数に分けました。
トークンエンドポイントの `selectTokenSigningKeys()` を呼ぶ形は、採りませんでした。
その関数はトークンエンドポイントのステップで、鍵が無いときにトークンエンドポイントの 500 の応答（`TokenEndpointError`）を投げ、アクセストークンの鍵も選ぶからです。

### ログアウトトークンを署名する

`signLogoutToken()` は、claim を組み立て、渡された鍵で署名します。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.ts（signLogoutToken）"
/**
 * クライアントに送るログアウトトークンを署名して返す。
 *
 * claim は logout-token-claims.ts の `buildLogoutTokenClaims()` で組み立てる。
 * `iss` は設定の `issuer`、`aud` はクライアントの `client_id`、`iat` は `issuedAt`、`exp` は `issuedAt` に `backchannelLogoutConfig.logoutTokenExpiresIn`（既定 120 秒）を足した時刻、`jti` は 32 バイトの乱数である。
 * `events` には、バックチャネルのログアウトのイベントを空のオブジェクトで入れる。
 * `sub` と `sid` は、渡された値を両方入れ、`nonce` は入れない。
 * `subject` は、そのクライアントの ID トークンの `sub` と同じ値を、`sid` は ID トークンの `sid` と同じ値を渡す。
 *
 * `signingKey` は、そのクライアントの ID トークンの署名鍵（`selectLogoutTokenSigningKey()`）である。
 * ヘッダーには、ID トークンと同じに、鍵から求めた `alg` と、鍵の ID の `kid` を入れ、`typ` は `logout+jwt` にする。
 * 型を ID トークンと分けるのは、ログアウトトークンを ID トークンとして受け取らせないためである。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.4
 * @spec RFC 8725 §3.11
 */
export async function signLogoutToken(
  deps: Pick<ProviderDependencies, 'config'>,
  input: { signingKey: SigningKey; clientId: string; subject: string; sid: string; issuedAt: number },
): Promise<string> {
  const { signingKey, clientId, subject, sid, issuedAt } = input;
  const claims = buildLogoutTokenClaims({
    issuer: deps.config.issuer,
    clientId,
    subject,
    sessionId: sid,
    issuedAt,
    expiresIn: backchannelLogoutConfig.logoutTokenExpiresIn,
    jti: generateRandomString(32),
  });
  const header = buildJoseHeader(getJwaAlgorithm(signingKey.privateKey), LOGOUT_TOKEN_TYPE, signingKey.keyId);
  return signJwt(header, { ...claims }, signingKey.privateKey);
}
```

core の `buildJoseHeader()`、`getJwaAlgorithm()`、`signJwt()`、`generateRandomString()` は、どれも core が export している関数です。
core のアクセストークンの署名も、`buildJoseHeader(getJwaAlgorithm(privateKey), 'at+jwt', keyId)` で、型を付けたヘッダーを作っています。
`signJwt()` は RSA と ECDSA の鍵だけで署名するので、`alg` が `none` のトークンは作られません。

core の `generateIdToken()` は使いませんでした。
この関数は、ヘッダーの `typ` を `JWT` に決め、ペイロードを ID Token として検証するからです。
core に、ログアウトトークンを署名する関数を足す形も、採りませんでした。
core が公開する API が変わり、core の changeset と、生成するコードが求める core の版の下限を上げる変更が要ります。
[ID Token に sid を入れる](../session-id/) も、同じ理由で変更を生成するコードの中に収めています。

### 送る先の規則を、jwks_uri と同じにする

送ってよい URI かは、`client-metadata.ts` の `isAllowedBackchannelLogoutUri()` が答えます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.ts（isAllowedBackchannelLogoutUri）"
/**
 * URI が、OP がログアウトトークンを送ってよい `backchannel_logout_uri` かを返す。
 *
 * クライアントの `jwks_uri` から鍵を取るときと同じ規則（core の `validateClientJwksUri()`）で確かめ、例外を投げなければ `true` を返す。
 * その規則は、絶対 URL であること、フラグメントと userinfo を含まないこと、スキームが `https` であること、ホストが `localhost` やループバック・私設・リンクローカルの IP リテラルでないことを求める。
 * `allowInsecure`（設定の `allowInsecureClientJwksUri`）が `true` なら、`http` と、`localhost` や私設のアドレスも通す。これは手元の開発のための設定である。
 * フラグメントと userinfo は、`allowInsecure` でも通さない。
 * ホストの名前が DNS でどのアドレスに解決されるかは確かめない。
 *
 * 送る先を OP の内側のネットワークへの踏み台にしないための規則で、ログアウトトークンを送る前に `sendLogoutRequest()` が使う。
 * 動的クライアント登録で値を受け付けるときには使わない。登録の後に設定を変えた OP や、設定で書いたクライアントの URI も、送る前に止めるためである。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.2
 * @spec RFC 8725 §3.10
 */
export function isAllowedBackchannelLogoutUri(uri: string, allowInsecure: boolean): boolean {
  try {
    validateClientJwksUri(uri, { allowInsecure });
    return true;
  } catch {
    return false;
  }
}
```

計画では、`sendLogoutRequest()` の中で `validateClientJwksUri()` を直接呼ぶ予定でした。
実装では、例外を真偽値に変える関数を、URI を読む `backchannelLogoutUriOf()` と同じファイルに置きました。
`backchannel_logout_uri` についての判定が一つのファイルにまとまり、送る処理は真偽値だけを見ればよくなります。

`validateClientJwksUri()` を使うのは、core の `validateRequestUri()` も、`request_uri` の宛先を同じ関数で確かめているからです。
外へ送る宛先の規則が、`jwks_uri`、`request_uri`、`backchannel_logout_uri` で一つになります。
`backchannel_logout_uri` のための確認の関数を新しく書く形は、規則が二つに分かれるので採りませんでした。
`allowInsecureClientJwksUri` を読む形は、`jwks_uri` を取る処理を手元の開発で通している方法に合わせたものです。
`backchannel_logout_uri` だけの開発用の設定を足す形もありますが、開発の OP で外す制限が二つの設定に分かれます。

### ログアウトリクエストを送る

`sendLogoutRequest()` は、一つのトークンを一つの URI へ送ります。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/delivery.ts（sendLogoutRequest）"
/**
 * ログアウトトークンを、クライアントの `backchannel_logout_uri` へ一度だけ POST し、RP がログアウトしたと答えたかを返す。
 *
 * 送る前に、宛先を `isAllowedBackchannelLogoutUri()` で、クライアントの `jwks_uri` と同じ規則に照らす。
 * `https` でない URI と、`localhost` やループバック・私設・リンクローカルの IP リテラルを指す URI には送らない（設定の `allowInsecureClientJwksUri` が `true` なら送る）。
 * 本文は `application/x-www-form-urlencoded` の `logout_token` だけで（`buildLogoutRequestBody()`）、依存の `outboundFetch`（なければ `globalThis.fetch`）で送る。
 * リダイレクトには従わず（`redirect: 'manual'`）、`backchannelLogoutConfig.requestTimeoutMs`（既定 5000 ミリ秒）で打ち切る。
 * リダイレクト先は、宛先の規則に照らしていないからである。
 * 応答の本文は読まずに捨て、200 と 204 を成功とする（`isSuccessfulLogoutResponse()`）。
 *
 * 送らなかったときと失敗したとき（ほかの状態コード、リダイレクト、打ち切り、接続の失敗）は、宛先のホストと理由だけを `console.warn` に書いて `false` を返す。
 * トークンと URI の全体はログに書かない。
 * 投げず、送り直さない。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.5
 * @spec OIDC Back-Channel Logout 1.0 §2.8
 * @spec RFC 8725 §3.10
 */
export async function sendLogoutRequest(
  deps: Pick<ProviderDependencies, 'config' | 'outboundFetch'>,
  input: { uri: string; logoutToken: string },
): Promise<boolean> {
  const { uri, logoutToken } = input;
  if (!isAllowedBackchannelLogoutUri(uri, deps.config.allowInsecureClientJwksUri)) {
    console.warn(
      `[oidc-provider] did not send a back-channel logout request to ${hostOf(uri)}: the backchannel_logout_uri is not an https URL of a public host without userinfo or a fragment`,
    );
    return false;
  }
  const fetchLogout = deps.outboundFetch ?? globalThis.fetch;
  let response: Response;
  try {
    // `redirect: 'error'` は、すべての実行環境の fetch が受け付けるわけではない（Cloudflare Workers）。
    // そのため `manual` にし、リダイレクトは 3xx（か opaqueredirect）の応答として失敗にする。
    response = await fetchLogout(uri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: buildLogoutRequestBody(logoutToken),
      redirect: 'manual',
      signal: AbortSignal.timeout(backchannelLogoutConfig.requestTimeoutMs),
    });
  } catch (error) {
    console.warn(`[oidc-provider] the back-channel logout request to ${hostOf(uri)} failed (${errorNameOf(error)})`);
    return false;
  }
  try {
    await response.body?.cancel();
  } catch {
    // 本文は使わないので、取り消しに失敗しても困らない。
  }
  if (isSuccessfulLogoutResponse(response.status)) return true;
  console.warn(
    `[oidc-provider] the back-channel logout request to ${hostOf(uri)} was answered with ${
      response.type === 'opaqueredirect' ? 'a redirect' : `HTTP ${response.status}`
    }`,
  );
  return false;
}
```

`hostOf()` と `errorNameOf()` は、同じファイルに置いた小さな関数で、URI のホスト（ポートを含む）と、投げられた値の名前（`TimeoutError`、`TypeError` など）を返します。
ログには、トークンも URI の全体も、エラーのメッセージも書きません。
fetch のエラーのメッセージには、URI の全体が入ることがあるからです。

外へ取りに行く処理は、core の `fetchRequestObjectByReference()`（`request_uri` の Request Object を取る関数）と同じ形にしました。
宛先を確かめてから、依存の `outboundFetch`（無ければ `globalThis.fetch`）で送り、`redirect: 'manual'` でリダイレクトに従わず、`AbortSignal.timeout()` で打ち切ります。
`redirect: 'manual'` にするのは、リダイレクト先が宛先の確認を通っていないからです。

計画のコードから、2 つの点を変えました。
1 つは、fetch と本文の取り消しを、別の `try` にしたことです。
計画では一つの `try` にしていたので、200 の応答の本文を取り消せなかったときに、成功した送信を失敗として記録するおそれがありました。
もう 1 つは、リダイレクトの応答のログです。
コードのコメントのとおり、`redirect: 'manual'` のリダイレクトは、3xx の状態コードか、`type` が `opaqueredirect` の応答として返ります。
後者は状態コードでは見分けられないので、ログに `a redirect` と書きます。

### セッションが終わったら、クライアントごとに並べて送る

`notifyBackchannelLogout()` は、機能の `session.ended` から呼ばれ、クライアントごとにトークンを作って送ります。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/delivery.ts（notifyBackchannelLogout）"
/**
 * 終えたセッションにログインしたクライアントのうち、`backchannel_logout_uri` を登録したクライアントへ、ログアウトトークンを並べて送る。
 *
 * クライアントは依存の `clientResolver` で探し、`backchannelLogoutUriOf()` で `backchannel_logout_uri` を読む。
 * 見つからないクライアントと、`backchannel_logout_uri` を登録していないクライアントには送らない。
 * クライアントごとに、そのクライアントの ID トークンと同じ鍵（`selectLogoutTokenSigningKey()`）で `signLogoutToken()` が署名し、`sendLogoutRequest()` で送る。
 * `sub` には、セッションのエンドユーザーをそのまま入れる。
 * この OP の `sub` は `public` の Subject Identifier だけで（ディスカバリーの `subject_types_supported`）、ID トークンもセッションのエンドユーザーをそのまま `sub` に入れるからである。
 * `sid` には、ID トークンと同じ値（`input.sid`）を入れる。
 * 発行する時刻は、すべてのトークンで同じにする。
 *
 * 送信はすべて同時に始め、すべてが終わるか打ち切られるまで待つ。
 * 1 件ずつ順に送ると、遅い RP の数だけエンドユーザーの待つ時間が延びるからである。
 * クライアントを探せないとき、署名できないとき（その `alg` の鍵がない）も、宛先のホスト（分かれば）と理由だけを `console.warn` に書いて、ほかのクライアントへの送信を続ける。
 * どの失敗でも投げない。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 * @spec OIDC Back-Channel Logout 1.0 §2.4
 * @spec OIDC Back-Channel Logout 1.0 §2.5
 */
export async function notifyBackchannelLogout(deps: SessionEndedDependencies, input: SessionEndedInput): Promise<void> {
  const issuedAt = Math.floor(Date.now() / 1000);
  await Promise.all(
    input.clientIds.map(async (clientId) => {
      let uri: string | undefined;
      try {
        const client = (await deps.clientResolver.findClient(clientId)) as RegisteredClient | null;
        uri = client === null ? undefined : backchannelLogoutUriOf(client);
        if (client === null || uri === undefined) return;
        const logoutToken = await signLogoutToken(deps, {
          signingKey: selectLogoutTokenSigningKey(deps, client),
          clientId,
          subject: input.subject,
          sid: input.sid,
          issuedAt,
        });
        await sendLogoutRequest(deps, { uri, logoutToken });
      } catch (error) {
        console.warn(
          `[oidc-provider] could not send a back-channel logout request${uri === undefined ? '' : ` to ${hostOf(uri)}`} (${errorNameOf(error)})`,
        );
      }
    }),
  );
}
```

この関数が呼ぶ関数は、次のとおりです。

- `backchannelLogoutUriOf()` は、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が、この機能の `client-metadata.ts` に置いた関数です。静的なクライアントのメンバーと、動的クライアント登録のクライアントの `registrationMetadata` の両方から、`backchannel_logout_uri` を読みます。
- `selectLogoutTokenSigningKey()`、`signLogoutToken()`、`sendLogoutRequest()` は、上の手順で示した関数です。

クライアントは、依存の `clientResolver` で探します。
動的クライアント登録の機能は、この依存を、自分のクライアントも探せるものに置き換えるので、動的に登録したクライアントも見つかります。

この関数を呼ぶのは、base の `endBrowserSession()` です。
ログアウトのエンドポイントがセッションを削除した後に、機能ごとに `session.ended` を呼びます。

```ts title="apps/hono/src/oidc-provider/session-end.ts（endBrowserSession の抜粋）"
  const input: SessionEndedInput = {
    sessionId,
    sid: await sessionIdClaimOf(sessionId),
    subject: session.subject,
    clientIds,
  };
  // 一つの機能の失敗で、ほかの機能の通知や Cookie を落とさないように、機能ごとに呼ぶ。
  for (const feature of features) {
    try {
      const result = await sessionEndedOf([feature], deps, input);
      ended.cookies.push(...result.cookies);
      ended.frontchannelLogoutUris.push(...result.frontchannelLogoutUris);
    } catch {
      console.warn(`[oidc-provider] the session.ended hook of the feature ${feature.id} failed; the logout went on without it`);
    }
  }
```

計画では、`notifyBackchannelLogout()` がセッション ID を受け取り、`sessionIdClaimOf()` で `sid` を計算する予定でした。
実装では、`endBrowserSession()` が一度だけ計算して `input.sid` で渡します。
`backchannel-logout` と `frontchannel-logout` が同じ値を RP へ送り、どちらの機能もセッション ID から `sid` を作る手順を持たずに済みます。
この形は、[CLI で選べるログアウトの機能を分ける](../cli-features/) が `session.ended` の入力に `sid` を足したことで決まりました。

計画では、`Promise.allSettled()` で全件を待ってから、失敗した件を読んでログに書く予定でした。
実装では、`Promise.all()` の中で、クライアントごとの `try` で失敗を受けます。
`try` の中で `uri` を覚えているので、クライアントを読んだ後の失敗では、ログに宛先のホストを書けます。
クライアントを探す処理が投げたときは、まだ URI が分からないので、ホストを書きません。
どの件も投げないので、`Promise.all()` は全件が終わるか打ち切られるまで待ちます。
`notifyBackchannelLogout()` が投げたとしても、`endBrowserSession()` が機能ごとに受けるので、ログアウトは続きます。

1 件ずつ順に送る形は、遅い RP の数だけエンドユーザーの待つ時間が延びるので、採りませんでした。
送信を待たずに返す形は、ケース [ログアウトリクエストの送り方](./logout-request-delivery/) の案 B にあたり、選ばれませんでした。

### 動的クライアント登録のステップ

動的クライアント登録で `backchannel_logout_uri` と `backchannel_logout_session_required` を受け付けるステップも、この機能のディレクトリにあります。
ステップの定義は、次のとおりです。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts（meta）"
export const meta = step({
  id: 'validate-backchannel-logout-metadata',
  endpoint: 'register',
  feature: 'backchannel-logout',
  kind: 'validate',
  label: 'バックチャネルのログアウトのメタデータを検証して登録する',
  spec: 'OIDC Back-Channel Logout 1.0 §2.2 / RFC 7591 §2',
  function: 'registerBackchannelLogoutMetadata',
  consumes: ['metadata', 'client', 'dpopClient', 'mtlsClient', 'postLogoutClient'],
  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient'],
  produces: ['backchannelLogoutClient', 'backchannelLogoutRejection'],
  removable: false,
  after: ['validate-metadata', 'validate-dpop-client-metadata', 'validate-mtls-client-metadata', 'validate-post-logout-redirect-uris'],
  before: ['store-client'],
});
```

登録エンドポイントの `pipeline.ts` への組み込みと、`registerBackchannelLogoutMetadata()` のコードは、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が示しています。
このステップは、`backchannel_logout_uri` が、絶対 URI で、フラグメントを含まず、スキームが `https`、または機密クライアントなら `http` であることを確かめます。
上の `isAllowedBackchannelLogoutUri()` の規則は、登録のときには当てず、送る前にだけ当てます。
`backchannel_logout_session_required` は、省略されれば `false` として登録し、登録の応答で返します。
値の規則は、ケース [登録するログアウトの URI を確かめる](../logout-client-metadata/logout-uri-validation/) が決めています。

### テストと変更メモ

テストは、Hono の側に書きました。
Next.js の雛形は同じ内容のファイルを持つので、Hono のテストが両方の内容を確かめます。
ただし、`packages/experimental` から移した 2 つのファイルのテスト（`logout-token-claims.test.ts` と `logout-request.test.ts`）は、移した関数と一緒に、Next.js の雛形にも同じものを置きました。
テストごとに確かめることは、各ケースの「確かめ方」に書きました。

- `apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts`：機能の定義の形、ディスカバリの値、`session` のフック。ログアウトのエンドポイントにリクエストを送り、ログアウトトークンが届くことも確かめます。
- `apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.test.ts`：`buildLogoutTokenClaims()` が返す claim。`packages/experimental` の `logout-token.test.ts` から、テストの名前を変えずに移しました。
- `apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts`：`selectLogoutTokenSigningKey()` の鍵の選び方と、`signLogoutToken()` のヘッダー、claim、署名。
- `apps/hono/src/oidc-provider/features/backchannel-logout/logout-request.test.ts`：`buildLogoutRequestBody()` の本文と、`isSuccessfulLogoutResponse()` の判定。`packages/experimental` の `logout-token.test.ts` から、テストの名前を変えずに移しました。
- `apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts`：`sendLogoutRequest()` と `notifyBackchannelLogout()` の送り方、送る先の規則、失敗したときの扱い。fetch は、`outboundFetch` に渡したスタブで置き換えます。
- `apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts`：`backchannelLogoutUriOf()` と `isAllowedBackchannelLogoutUri()`。
- `apps/hono/src/oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.test.ts`：動的クライアント登録のステップ。ケース [登録するログアウトの URI を確かめる](../logout-client-metadata/logout-uri-validation/) が名指しています。

この機能を有効にした apps では、既にあるテストの期待も変わりました。
ディスカバリのエンドポイントのテスト（`endpoints/discovery/pipeline.test.ts` など）は、2 つの値と `claims_supported` の `sid` を期待します。
動的クライアント登録のテストは、201 の応答の `backchannel_logout_session_required: false` を期待します。
ID Token の `sid` を期待するテストは、[ID Token に sid を入れる](../session-id/) が示します。

この記録を書くときに、`apps/hono` で `features/backchannel-logout` の 5 つのテストファイルと `endpoints/discovery/pipeline.test.ts` を走らせ、92 のテストが通ることを確かめました。
関数を移した後に、移した 2 つのテストファイルを加えて同じように走らせ、8 つのファイルの 98 のテストが通ることを確かめました。
tests/e2e には、バックチャネルのログアウトのテストはありません。
OIDF Conformance Suite の Back-Channel OP の認定計画は、[ログアウトの認定計画を手元と CI で走らせる](../conformance/) が、サンプル `hono-cloudflare` で走らせられるようにしました。
2026-12-15 に、この実装の OP で認定計画を手元で走らせると、2 つのモジュールは、6 つの `response_type` のどれでも PASSED になりました。
CI では、まだ走らせていません。

関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` に、Hono と Next.js のそれぞれの関数の節として書きました。
この機能の分は、`selectLogoutTokenSigningKey`、`signLogoutToken`、`sendLogoutRequest`、`notifyBackchannelLogout`、`hostOf`、`errorNameOf`、`backchannelLogoutUriOf`、`isAllowedBackchannelLogoutUri`、`registerBackchannelLogoutMetadata`、`isRegistrableBackchannelLogoutUri`、`registeredValueOf`、`invalidClientMetadata`、`buildLogoutTokenClaims`、`buildLogoutRequestBody`、`isSuccessfulLogoutResponse` です。
エンドポイントに届く関数を足すと、CI の `map` ジョブの地図のビルドは、その関数に関連するテスト（`describe` がその関数を名指すテストなど）を求めます（`apps/map/changes/README.md`）。
そこで、上のテストの `describe` に関数の名前を書きました。
機能を registry に足すこと、changeset、ライブラリのドキュメントのページは、[CLI で選べるログアウトの機能を分ける](../cli-features/) に書かれています。

## 検討事項

この方針の下にあるケースは 4 つです。
最初の 2 つがログアウトトークンの中身、3 つ目が送り方、4 つ目がディスカバリの値です。

1. [ログアウトトークンの claim と署名](./logout-token-claims/)：上の「claim は純関数で組み立てる」「署名の鍵を、ID Token と同じ規則で選ぶ」「ログアウトトークンを署名する」から出てきた検討です。必須の claim、`nonce` を入れないこと、`sub` か `sid` の少なくとも一方を入れること、ID Token と同じ鍵と `alg` で署名することは、仕様が決めているので、仕様どおりと見立て、合意を待たずに実装しました。記録は人の確認を待ちます。
2. [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/)：同じ `signLogoutToken()` の、ヘッダーの `typ`、`exp` までの秒数、`sub` と `sid` の渡し方から出てきた検討です。仕様は、型を付けることを推奨し、短い有効期限を勧め、`sub` と `sid` の両方を許すので、選ぶ余地がありました。2026-12-15 に会話で問い 7 として尋ね、人は、`logout+jwt`、120 秒、両方をいつも入れる案 A を選びました。そのとおりに実装しました。
3. [ログアウトリクエストの送り方](./logout-request-delivery/)：上の「送る先の規則を、jwks_uri と同じにする」「ログアウトリクエストを送る」「セッションが終わったら、クライアントごとに並べて送る」から出てきた検討です。POST と本文、成功の状態コードは仕様が決めていますが、並べるか、待つ時間、失敗したときの扱い、送り直し、送る先の規則は OP に任されています。同じ問い 7 で、人は、並べて送り、5 秒で打ち切り、失敗してもログアウトを続け、`jwks_uri` と同じ規則の宛先にだけ送る案 A を選びました。そのとおりに実装しました。
4. [バックチャネルの discovery の値](./backchannel-discovery/)：上の「機能の定義を置いた」の `discovery` から出てきた検討です。バックチャネルのログアウトに対応し、`sid` を渡せる OP が載せる値は、仕様が決めているので、仕様どおりと見立て、合意を待たずに実装しました。記録は人の確認を待ちます。

ファイルの分け方、設定の置き場所、署名に core の関数を使うこと、フックから呼ぶ形は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../cli-features/feature-placement/) の案 A に合わせて、`buildLogoutTokenClaims()` を `logout-token-claims.ts` に、`buildLogoutRequestBody()` と `isSuccessfulLogoutResponse()` を `logout-request.ts` に、`packages/experimental` から移した。振る舞いは変えていない。
