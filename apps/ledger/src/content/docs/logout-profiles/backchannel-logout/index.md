---
title: "バックチャネルでログアウトを知らせる"
description: backchannel-logout の機能に、ディスカバリの値と、セッションを終えたときにクライアントごとにログアウトトークンを署名して backchannel_logout_uri へ並べて POST する処理を置き、logout エンドポイントからは session.ended のフックで呼ぶ計画。
status: proposed
focus: [backchannel, discovery]
---

## このページを読む目的

Back-Channel Logout 1.0 を、`backchannel-logout` の機能のどのファイルに、どう実装するかを、計画しているコードで確かめるためのページです。
OP は、ログアウトのエンドポイントでセッションを終えたときに、そのセッションでログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、署名したログアウトトークンを POST します。
まだ実装していません。
読んだ後は、下の「検討事項」の 4 つのケースへ進んでください。
その次の実装方針は、同じ場面で iframe を開く [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) です。

## 判断してほしいこと

- 機能のディレクトリに、設定（`config.ts`）、トークンの署名（`logout-token.ts`）、送信（`delivery.ts`）、機能の定義（`feature.ts`）を分けて置く形でよいか。
- claim を experimental の `buildLogoutTokenClaims()` で組み立て、署名を core の `buildJoseHeader()` と `signJwt()` でする形でよいか。core にログアウトトークンの関数を足す形は採っていません。
- 送る処理を、機能の `session.ended` のフックから呼び、ログアウトのエンドポイントのステップに直接書かない形でよいか。
- 送る宛先の確かめ方に、core の `validateClientJwksUri()` と OP の設定 `allowInsecureClientJwksUri` をそのまま使う形でよいか。設定の名前は `jwks_uri` を指していて、開発用に有効にすると、`jwks_uri` と `backchannel_logout_uri` の制限が一緒に外れます。
- 待つ時間とトークンの有効期限を、機能の設定 `backchannelLogoutConfig` に置く形でよいか。

OP の振る舞いは、4 つのケースで決めます。

- 必ず入れる claim、入れない claim、署名の鍵は、[ログアウトトークンの claim と署名](./logout-token-claims/) で、仕様が決めていると見立てました。その読み方でよいかを確かめてください。
- ヘッダーの `typ`、有効期限、`sub` と `sid` のどちらを入れるかは、[ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で選んでください。
- 並べて送るか、待つ時間、失敗したとき、送る宛先の規則は、[ログアウトリクエストの送り方](./logout-request-delivery/) で選んでください。
- ディスカバリに載せる値は、[バックチャネルの discovery の値](./backchannel-discovery/) で、仕様が決めていると見立てました。その読み方でよいかを確かめてください。

2 つ目と 3 つ目のケースは、2026-12-15 に会話で問い 7 として尋ね、答えはまだです。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は、「RP の backchannel_logout_uri へ logout token を POST する」です。
「セッションを終える」の後にあり、「post_logout_redirect_uri へ戻すか、ログアウトした画面を出す」の前にあります。
OP は、この箱の送信が終わってから、エンドユーザーを RP へ戻すか、ログアウトした画面を出します。
この箱は、この対応で足します。

2 つ目は、「ディスカバリで、ログアウトの方式を知らせる」です。
`backchannel-logout` の機能を有効にした OP は、ここに、バックチャネルのログアウトに対応することと、`sid` を渡せることを載せます。

手前のページで、次のことが済んでいます。

- [CLI で選べるログアウトの機能を分ける](../cli-features/) は、この機能を、`rp-initiated-logout` を前提にする実験的な機能として registry と `features/enabled.ts` に足し、`Feature` に `session` のフックを足します。
- [ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) は、`backchannel_logout_uri` を、この機能の `config.ts` が `RegisteredClient` に足すメンバーにし、それを読む関数と、動的クライアント登録で受け付けるステップを置きます。
- [ID Token に sid を入れる](../session-id/) は、セッション ID から `sid` を作る `sessionIdClaimOf()` を足し、ID Token に入れます。ログアウトトークンの `sid` も、同じ関数で作ります。
- [セッションにログインしたクライアントを記録する](../logged-in-clients/) は、セッションごとにログインしたクライアントを記録し、ログアウトのエンドポイントがセッションを終えたときに、機能の `session.ended` を、セッション ID、エンドユーザー、記録したクライアントを渡して呼びます。

後には、次のページが続きます。

- 次の [フロントチャネルでログアウトを知らせる](../frontchannel-logout/) は、同じ `session.ended` から、RP のログアウトの URI を返し、ログアウトの画面に iframe で並べます。
- [check_session_iframe と session_state を出す](../session-management/) は、通知を送らずに、RP が OP の iframe にセッションの変化を尋ねる仕組みを足します。
- [ログアウトの認定計画を手元と CI で走らせる](../conformance/) は、Back-Channel OP の認定計画を走らせ、このページの振る舞いを確かめます。

## 実装

まだ実装していません。
以下は、実装の前の計画で、型検査もテストもまだしていません。
ヘッダーの `typ`、有効期限、`sub` と `sid` の入れ方は、ケース [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で推す案 A の形です。
送り方と宛先の規則は、ケース [ログアウトリクエストの送り方](./logout-request-delivery/) で推す案 A の形です。
ほかの案が選ばれたときにどこが変わるかは、各手順の最後に書きました。

問い 7 の答えを待つ間に実装するのは、仕様が決める部分です。
最初の手順の `discovery` がそれにあたります。
必須の claim を組み立てる関数は、experimental にすでにあります。
署名と送信は、問い 7 の答えを受けてから実装します。

apps/hono に置くファイルは、Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/backchannel-logout/` にも、拡張子の無い import にして同じ内容で置きます。
この機能はエンドポイントを持たないので、Next.js のルートは足しません。

### 機能の定義を置く

機能の定義は、ディスカバリの値と、`session` のフックだけを持ちます。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/feature.ts（計画）"
import { defineFeature } from '../feature.js';
import { notifyBackchannelLogout } from './delivery.js';

/**
 * EXPERIMENTAL — OpenID Connect Back-Channel Logout 1.0: when the end session
 * endpoint of rp-initiated-logout ends a browser session, the OP POSTs a
 * Logout Token to the backchannel_logout_uri of every client that logged in
 * with that session (delivery.ts). Settings are in config.ts.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it
 * may change in a breaking way between releases.
 */
export const backchannelLogout = defineFeature({
  id: 'backchannel-logout',
  // Back-Channel Logout 1.0 §2.1 metadata. The sid of the Logout Tokens is in the ID Tokens too.
  discovery: () => ({
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    identifiesSessions: true,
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

`session.identifiesSessions` を `true` にすると、[ID Token に sid を入れる](../session-id/) の計画で、OP が発行する ID Token に `sid` が入り、[セッションにログインしたクライアントを記録する](../logged-in-clients/) の計画で、セッションにクライアントが記録されます。
`session.ended` は、ログアウトトークンを送り終えてから、空のオブジェクトを返します。
バックチャネルは、ブラウザに Cookie も iframe も足さないからです。

送る処理を、ログアウトのエンドポイントのステップ（`rp-initiated-logout` の `process-end-session-request.ts` と `approve-logout.ts`）に直接書く形は、採りませんでした。
機能のファイルは、ほかの機能のファイルを import できません（import の境界の lint）。
ステップから `backchannel-logout` の関数を呼ぶには、`rp-initiated-logout` の機能が `backchannel-logout` を import することになります。
フックで呼ぶ形を選んだ理由は、[CLI で選べるログアウトの機能を分ける](../cli-features/) の「共通の部分を base に置き、フックでつなぐ」に書かれています。

### 設定を置く

機能の `config.ts` には、2 つのものを置きます。
1 つは、`RegisteredClient` に足す `backchannelLogoutUri` と `backchannelLogoutSessionRequired` のメンバーで、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) がその形を示しています。
もう 1 つは、この機能の設定です。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/config.ts（計画している抜粋）"
/**
 * EXPERIMENTAL — settings for Back-Channel Logout.
 *
 * logoutTokenExpiresIn: the seconds after its iat a Logout Token expires.
 * requestTimeoutMs: how long the OP waits for one RP to answer a logout
 * request before it gives up on that request.
 */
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

ケース [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/) で案 C が選ばれたら、`logoutTokenExpiresIn` は置かず、OP の設定の `idTokenExpiresIn` を読みます。

### claim は experimental の関数で組み立てる

ログアウトトークンの claim を組み立てる関数は、この対応の準備で `packages/experimental` に置き、テストと一緒にコミットしてあります。

```ts title="packages/experimental/src/backchannel-logout/logout-token.ts（buildLogoutTokenClaims、すでにあるコード）"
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
同じファイルには、本文を作る `buildLogoutRequestBody()` と、RP の応答を判定する `isSuccessfulLogoutResponse()` もあります。

```ts title="packages/experimental/src/backchannel-logout/logout-token.ts（buildLogoutRequestBody と isSuccessfulLogoutResponse、すでにあるコード）"
export function buildLogoutRequestBody(logoutToken: string): string {
  return new URLSearchParams({ logout_token: logoutToken }).toString();
}

export function isSuccessfulLogoutResponse(status: number): boolean {
  return status === 200 || status === 204;
}
```

claim の組み立てと判定を experimental の純関数にしたのは、ほかの実験的な機能と同じく、仕様の解釈を、生成するコードの外で一か所に保つためです。
署名と送信は、鍵とネットワークを使うので、生成するコードの側に置きます。
`sub` と `sid` のどちらを渡すかは呼び出し側が決めるので、問い 7 の答えがどの案になっても、この関数は変えません。

### ログアウトトークンを署名する

`signLogoutToken()` は、claim を組み立て、渡された鍵で署名します。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.ts（計画）"
import { buildJoseHeader, generateRandomString, getJwaAlgorithm, signJwt, type SigningKey } from '@maronn-openid-connect/core';
import { LOGOUT_TOKEN_TYPE, buildLogoutTokenClaims } from '@maronn-openid-connect/experimental/backchannel-logout';
import type { ProviderDependencies } from '../../dependencies.js';
import { backchannelLogoutConfig } from './config.js';

/**
 * クライアントに送るログアウトトークンを署名して返す。
 *
 * claim は experimental の `buildLogoutTokenClaims()` で組み立てる。
 * `iss` は設定の `issuer`、`aud` はクライアントの `client_id`、`exp` は `issuedAt` に `backchannelLogoutConfig.logoutTokenExpiresIn` を足した時刻、`jti` は 32 バイトの乱数である。
 * `sub` と `sid` は、渡された値を両方入れ、`nonce` は入れない。
 * `signingKey` はそのクライアントの ID Token の署名鍵で、ヘッダーには鍵から求めた `alg`、`typ: logout+jwt`、鍵 ID の `kid` を入れる。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.4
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

core の `buildJoseHeader()`、`getJwaAlgorithm()`、`signJwt()` は、どれも core が export している関数です。
core のアクセストークンの署名も、`buildJoseHeader(getJwaAlgorithm(privateKey), 'at+jwt', keyId)` で、型を付けたヘッダーを作っています。
`signJwt()` は RSA と ECDSA の鍵だけで署名するので、`alg` が `none` のトークンは作られません。

core の `generateIdToken()` は使いません。
この関数は、ヘッダーの `typ` を `JWT` に決め、ペイロードを ID Token として検証するからです。
core に、ログアウトトークンを署名する関数を足す形も、採りませんでした。
core が公開する API が変わり、core の changeset と、生成するコードが求める core の版の下限を上げる変更が要ります。
[ID Token に sid を入れる](../session-id/) も、同じ理由で変更を生成するコードの中に収めています。

ケースで別の案が選ばれたら、次のところが変わります。
案 B なら、`LOGOUT_TOKEN_TYPE` の代わりに `'JWT'` を渡します。
案 D なら、呼び出し側が、`backchannel_logout_session_required` を登録していないクライアントには `sid` を渡さず、`input.sid` を省けるようにします。
案 E なら、`subject` を渡しません。

### ログアウトリクエストを送る

`sendLogoutRequest()` は、一つのトークンを一つの URI へ送ります。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/delivery.ts（sendLogoutRequest の計画）"
/**
 * ログアウトトークンを、クライアントの `backchannel_logout_uri` へ一度だけ POST し、RP がログアウトしたと答えたかを返す。
 *
 * 送る前に、宛先を core の `validateClientJwksUri()` で、クライアントの `jwks_uri` と同じ規則に照らす。
 * `https` でない URI と、`localhost` やループバック・私設・リンクローカルの IP リテラルを指す URI には送らない（設定の `allowInsecureClientJwksUri` が `true` なら送る）。
 * 本文は `application/x-www-form-urlencoded` の `logout_token` だけで、リダイレクトには従わず、`backchannelLogoutConfig.requestTimeoutMs` で打ち切る。
 * 応答の本文は読まずに捨て、200 と 204 を成功とする。
 * 送らなかったときと失敗したときは、ホストと理由だけを `console.warn` に書いて `false` を返し、投げない。送り直さない。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.5
 * @spec OIDC Back-Channel Logout 1.0 §2.8
 */
export async function sendLogoutRequest(
  deps: Pick<ProviderDependencies, 'config' | 'outboundFetch'>,
  input: { uri: string; logoutToken: string },
): Promise<boolean> {
  const { uri, logoutToken } = input;
  try {
    validateClientJwksUri(uri, { allowInsecure: deps.config.allowInsecureClientJwksUri });
  } catch {
    console.warn(`[oidc-provider] did not send a back-channel logout request to ${hostOf(uri)}: not an https URL of a public host`);
    return false;
  }
  const fetchLogout = deps.outboundFetch ?? globalThis.fetch;
  try {
    const response = await fetchLogout(uri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: buildLogoutRequestBody(logoutToken),
      redirect: 'manual',
      signal: AbortSignal.timeout(backchannelLogoutConfig.requestTimeoutMs),
    });
    await response.body?.cancel();
    if (isSuccessfulLogoutResponse(response.status)) return true;
    console.warn(`[oidc-provider] the back-channel logout request to ${hostOf(uri)} was answered with HTTP ${response.status}`);
  } catch (error) {
    console.warn(`[oidc-provider] the back-channel logout request to ${hostOf(uri)} failed (${errorNameOf(error)})`);
  }
  return false;
}
```

`hostOf()` と `errorNameOf()` は、同じファイルに置く小さな関数で、URI のホストと、エラーの名前を返します。
ログには、トークンも URI の全体も書きません。

外へ取りに行く処理は、core の `fetchRequestObjectByReference()`（`request_uri` の Request Object を取る関数）と同じ形にしました。
宛先を確かめてから、依存の `outboundFetch`（無ければ `globalThis.fetch`）で送り、`redirect: 'manual'` でリダイレクトに従わず、`AbortSignal.timeout()` で打ち切ります。
`redirect: 'manual'` にするのは、リダイレクト先が宛先の確認を通っていないからです。
core のその関数のコメントによれば、`redirect: 'error'` は Cloudflare Workers の fetch が受け付けません。

宛先の確認に `validateClientJwksUri()` を使うのは、core の `validateRequestUri()` も、`request_uri` の宛先を同じ関数で確かめているからです。
外へ送る宛先の規則が、`jwks_uri`、`request_uri`、`backchannel_logout_uri` で一つになります。
`backchannel_logout_uri` のための確認の関数を新しく書く形は、規則が二つに分かれるので採りませんでした。
`allowInsecureClientJwksUri` を読む形は、`jwks_uri` を取る処理を手元の開発で通している方法に合わせたものです。
`backchannel_logout_uri` だけの開発用の設定を足す形もありますが、開発の OP で外す制限が二つの設定に分かれます。

ケース [ログアウトリクエストの送り方](./logout-request-delivery/) で案 D が選ばれたら、宛先の確認は、機密クライアントの `http` を通し、ホストのアドレスを見ない形に変わります。
案 C なら、失敗した送信を覚えて後で送り直す仕組みが、別に要ります。

### セッションが終わったら、クライアントごとに並べて送る

`notifyBackchannelLogout()` は、機能の `session.ended` から呼ばれ、クライアントごとにトークンを作って送ります。

```ts title="apps/hono/src/oidc-provider/features/backchannel-logout/delivery.ts（notifyBackchannelLogout の計画）"
/**
 * 終えたセッションでログインしたクライアントのうち、`backchannel_logout_uri` を登録したクライアントへ、ログアウトトークンを並べて送る。
 *
 * `sid` は、ID Token と同じく `sessionIdClaimOf()` でセッション ID から作る。
 * クライアントごとに、そのクライアントの ID Token と同じ署名鍵を選び、`signLogoutToken()` で署名して、`sendLogoutRequest()` で送る。
 * すべての送信が終わるか打ち切られるまで待ち、どれかが失敗しても投げない。
 * 見つからないクライアントと、`backchannel_logout_uri` を登録していないクライアントには送らない。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 * @spec OIDC Back-Channel Logout 1.0 §2.4
 */
export async function notifyBackchannelLogout(
  deps: Pick<ProviderDependencies, 'config' | 'clientResolver' | 'idTokenSigningKeys' | 'outboundFetch'>,
  input: { sessionId: string; subject: string; clientIds: readonly string[] },
): Promise<void> {
  const sid = await sessionIdClaimOf(input.sessionId);
  const issuedAt = Math.floor(Date.now() / 1000);
  const results = await Promise.allSettled(
    input.clientIds.map(async (clientId) => {
      const client = (await deps.clientResolver.findClient(clientId)) as RegisteredClient | null;
      const uri = client === null ? undefined : backchannelLogoutUriOf(client);
      if (client === null || uri === undefined) return;
      // ID Token と同じ鍵を、トークンエンドポイントの `selectTokenSigningKeys()` と同じ順で選ぶ。
      const alg = client.idTokenSignedResponseAlg ?? deps.config.requiredResponseSigningAlg;
      const signingKey = selectSigningKeyByAlg(deps.idTokenSigningKeys, alg);
      const logoutToken = await signLogoutToken(deps, { signingKey, clientId, subject: input.subject, sid, issuedAt });
      await sendLogoutRequest(deps, { uri, logoutToken });
    }),
  );
  for (const result of results) {
    if (result.status === 'rejected') {
      console.warn(`[oidc-provider] could not send a back-channel logout request (${errorNameOf(result.reason)})`);
    }
  }
}
```

この関数が呼ぶ関数は、次のとおりです。

- `sessionIdClaimOf()` は、[ID Token に sid を入れる](../session-id/) が共有の `session.ts` に足す関数で、セッション ID の SHA-256 から `sid` を作ります。ID Token の `sid` と同じ値になるので、RP は ID Token で受け取った `sid` と照らせます。
- `backchannelLogoutUriOf()` は、[ログアウトのメタデータをクライアントに持たせる](../logout-client-metadata/) が、この機能の `client-metadata.ts` に置く関数です。静的なクライアントのメンバーと、動的クライアント登録のクライアントの `registrationMetadata` の両方から、`backchannel_logout_uri` を読みます。
- `selectSigningKeyByAlg()` は core の関数で、`alg` の合う鍵を、鍵の配列の先頭から選びます。合う鍵が無ければ投げます。

クライアントは、依存の `clientResolver` で探します。
動的クライアント登録の機能は、この依存を、自分のクライアントも探せるものに置き換えるので、動的に登録したクライアントも見つかります。
署名の鍵が見つからないときは、`selectSigningKeyByAlg()` が投げ、`Promise.allSettled()` がその一件だけを失敗として受け取ります。
そのときは理由だけをログに書き、ほかのクライアントへの送信と、ログアウトは続きます。
その `alg` の鍵が無いなら、OP はそのクライアントに ID Token も発行できないので、設定の誤りです。

1 件ずつ順に送る形は、遅い RP の数だけエンドユーザーの待つ時間が延びるので、採りませんでした。
送信を待たずに返す形は、ケースの案 B にあたります。

### テストと変更メモ

テストは、Hono の側に書く計画です。
Next.js の雛形は同じ内容のファイルを持つので、Hono のテストが両方の内容を確かめます。
テストごとに確かめることは、各ケースの「確かめ方」に書きました。

- `apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts`：ディスカバリの値と、`session` のフック。
- `apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts`：`signLogoutToken()` のヘッダー、claim、署名。
- `apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts`：`sendLogoutRequest()` と `notifyBackchannelLogout()` の送り方、宛先の規則、失敗したときの扱い。

関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` に、`signLogoutToken`、`sendLogoutRequest`、`notifyBackchannelLogout` の節として書きます。
エンドポイントに届く関数を足すと、CI の `map` ジョブの地図のビルドは、その関数に関連するテスト（`describe` がその関数を名指すテストなど）を求めます（`apps/map/changes/README.md`）。
そこで、上のテストの `describe` に関数の名前を書きます。
機能を registry に足すこと、changeset、ライブラリのドキュメントのページは、[CLI で選べるログアウトの機能を分ける](../cli-features/) に書かれています。

## 検討事項

この方針の下にあるケースは 4 つです。
最初の 2 つがログアウトトークンの中身、3 つ目が送り方、4 つ目がディスカバリの値です。

1. [ログアウトトークンの claim と署名](./logout-token-claims/)：上の「claim は experimental の関数で組み立てる」と「ログアウトトークンを署名する」から出てきた検討です。必須の claim、`nonce` を入れないこと、`sub` か `sid` の少なくとも一方を入れること、ID Token と同じ鍵と `alg` で署名することは、仕様が決めているので、仕様どおりと見立てました。合意を待たずに実装し、記録は人の確認を待ちます。
2. [ログアウトトークンの typ、有効期限、sub と sid](./logout-token-typ-and-lifetime/)：同じ `signLogoutToken()` の、ヘッダーの `typ`、`exp` までの秒数、`sub` と `sid` の渡し方から出てきた検討です。仕様は、型を付けることを推奨し、短い有効期限を勧め、`sub` と `sid` の両方を許すので、選ぶ余地があります。`logout+jwt`、120 秒、両方をいつも入れる案 A を推し、ほかに 4 つの案を比べました。2026-12-15 に会話で問い 7 として尋ね、答えはまだです。
3. [ログアウトリクエストの送り方](./logout-request-delivery/)：上の「ログアウトリクエストを送る」と「セッションが終わったら、クライアントごとに並べて送る」から出てきた検討です。POST と本文、成功の状態コードは仕様が決めていますが、並べるか、待つ時間、失敗したとき、送り直し、宛先の規則は OP に任されています。並べて送り、5 秒で打ち切り、失敗してもログアウトを続け、`jwks_uri` と同じ規則の宛先にだけ送る案 A を推し、ほかに 4 つの案を比べました。問い 7 として尋ね、答えはまだです。
4. [バックチャネルの discovery の値](./backchannel-discovery/)：上の「機能の定義を置く」の `discovery` から出てきた検討です。バックチャネルのログアウトに対応し、`sid` を渡せる OP が載せる値は、仕様が決めているので、仕様どおりと見立てました。合意を待たずに実装し、記録は人の確認を待ちます。

ファイルの分け方、設定の置き場所、署名に core の関数を使うこと、フックから呼ぶ形は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
