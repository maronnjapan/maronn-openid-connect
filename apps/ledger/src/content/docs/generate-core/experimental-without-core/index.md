---
title: "experimental と google-login が core を使わないようにする"
description: experimental が core から使う関数とクラス 13 個と型 10 個を、JSDoc とテストごと internal/ に写し、google-login は nonce の乱数を Web Crypto で作る。どちらも core への依存を消し、core を import しないことを lint とリリースの検査で確かめる。
status: implemented
focus: [ experimental, googleLogin ]
prs: [ 328 ]
---

## このページを読む目的

[対応のページ](../) の PR 2 で、npm で公開し続ける experimental と google-login から、core への依存を消した方法を、コードで確かめるページです。
[前の方針](../core-source-types/) で、core のソースは Node の型が無くても型検査が通る形になりました。
この方針では、その core から experimental が使う関数を、experimental の中に写しました。
読んだ後は、[CLI が core を生成し、core のパッケージを消す](../cli-generates-core/) へ進んでください。

## 判断してほしいこと

- 写す範囲を、experimental が使う 13 個と、それらが内部で呼ぶ関数、JSDoc、core にあるテストにした形でよいか。
- 写したコードと core のコードが、この後に別々に直される形でよいか。core の関数を直したときは、experimental の写しも直すかを、人が確かめる必要があります。写しの各ファイルの先頭に、写し元を書きました。
- ID-JAG の発行で、リゾルバが投げた core の `TokenError` を、`name` が `'TokenError'` であることで見分ける形でよいか（「エラーの判定を、これまでと同じにする」）。core の `TokenError` の `name` を変えると、この判定が外れます。
- google-login の nonce を、core の関数を写さずに、Web Crypto の `crypto.getRandomValues()` で作る形でよいか。初めは `node:crypto` の `randomBytes()` で作っていましたが、Node.js が無くても動かせる実装にしてほしいと言われて直しました。
- google-login は、この作業の前から、`id-token.ts` の `google-auth-library` と、`redirect-credential.ts` の `node:crypto` で Node.js に頼っています。google-login を Node.js が無くても動かせるようにするには、この 2 つを替える必要があります。`google-auth-library` の型（`TokenPayload`、`OAuth2Client`、`OAuth2ClientOptions`）を、export する型と `createGoogleIdTokenVerifier()` の引数に使っているので、替えると export と引数が変わります。この PR では替えていません。
- リリースの検査を、「core を peer にして下限を守る」決まりから、「core を `package.json` に書かない」決まりに替え、Changesets の `onlyUpdatePeerDependentsWhenOutOfRange` を消した形でよいか。

## いま見ているところ

図の「npm の experimental」と「npm の google-login」です。
これまでは、どちらも core を peerDependency にしていて、experimental の 9 つのファイルと google-login の 1 つのファイルが `@maronn-openid-connect/core` を import していました。
この後の PR 3 で core の公開をやめるので、その前に、公開するパッケージが core を使わない形にしました。
生成したコードは、この後も npm の experimental と google-login を import します。
core は、この PR の後も npm に残ります。

## 実装

### experimental が core から使うものを internal/ に写す

experimental のテスト以外のファイルは、core から関数とクラスを 13 個、型を 10 個 import していました。

```diff lang="ts" title="packages/experimental/src/id-jag/issue-id-jag.ts（import の終わり）"
   type SigningKey,
   type TokenClientInfo,
   type TokenRequestParams,
-} from '@maronn-openid-connect/core';
+} from '../internal/index.js';
```

13 個を、内部で呼ぶ関数と JSDoc ごと、`packages/experimental/src/internal/` に写しました。
ファイルは写し元と同じ名前にしました。
写し元は、core の `crypto-utils.ts`、`id-token.ts`、`refresh-token-grant.ts`、`client-auth.ts`、`token-error.ts`、`error-utils.ts` の 6 つです。
関数ごとに、JSDoc を含めて写し元と同じ文字列であることを、スクリプトで確かめました。
各ファイルの先頭には、写し元と、写しを直すときの決まりを書きました。

```ts title="packages/experimental/src/internal/id-token.ts（先頭）"
/**
 * core の `id-token.ts` から、experimental の機能が使う関数と、その関数が呼ぶ関数を、JSDoc ごと写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */
```

experimental の機能は、入口の `internal/index.ts` から import します。
入口は、これまで core から import していた 13 個と型 10 個だけを export します。
`internal/` は `package.json` の `exports` に足さないので、利用者は import できません。

```ts title="packages/experimental/src/internal/index.ts（抜粋）"
export {
  extractAlgorithmParamsFromJwk,
  generateRandomString,
  importJwkForJwsVerification,
} from './crypto-utils.js';
export { sanitizeErrorDescription } from './error-utils.js';
export { TokenError } from './token-error.js';
export { IdTokenHintError, validateIdTokenHint } from './id-token.js';
```

型 10 個（`AccessTokenInfo`、`AccessTokenResolver`、`AuthenticationSessionResolver`、`Jwk`、`JwkSet`、`RefreshTokenInfo`、`RefreshTokenResolver`、`SigningKey`、`TokenClientInfo`、`TokenRequestParams`）は、core の `jwks.ts`、`signing-key.ts`、`token-request.ts`、`userinfo.ts`、`authentication-session.ts` から、同じ形で写しました。
それらが参照する型（`ClientAuthMethod`、`ClaimsParameter` など）も一緒に写しました。
生成したコードは、core の型の値を experimental の関数へ渡すので、型の形を core と同じにしています。

採らなかった形は次のとおりです。

- **型を experimental に合わせて書き直す**：計画では「型を experimental の中に定義する」としていました。写し元と同じ形にしておくと、core の型を変えたときに、どこを直すかを写し元のファイルから辿れます。
- **core のファイルを丸ごと写す**：手順書を書くときに試した形です。使わない関数まで持つと、直すかを確かめる範囲が増えます。

### テストを core から切り離す

写した関数のテストを、core のテストから、同じ名前のファイル（`crypto-utils.test.ts`、`id-token.test.ts`、`id-token-hint-steps.test.ts`、`token-request.test.ts`、`token-request-steps.test.ts`、`client-auth-steps.test.ts`、`error-utils.test.ts`）に写しました。
core のテストは、core の `sign()`、`signJwt()`、`generateIdToken()`、`exportPublicJwk()` で署名や JWK を作ります。
これらは写していないので、同じ値を作るテスト用の関数を `internal/test-helpers.ts` に置きました。
テスト用の関数は、テストされる関数（`./crypto-utils.ts` など）を使いません。

```ts title="packages/experimental/src/internal/test-helpers.ts（抜粋）"
/**
 * ID トークンに署名する。core の `generateIdToken()` と同じヘッダー（`alg`、`typ`、`kid`）で署名する。
 *
 * core の `generateIdToken()` と違い、ペイロードを検証しない。
 */
export async function signTestIdToken(options: {
  payload: Record<string, unknown>;
  privateKey: CryptoKey;
  keyId?: string;
}): Promise<string> {
  const header: Record<string, string> = { alg: testJwaAlgorithmOf(options.privateKey), typ: 'JWT' };
  if (options.keyId) header.kid = options.keyId;
  return signTestJws(header, options.payload, options.privateKey);
}
```

experimental の機能のテストのうち、core を import していた 5 つのファイルは、import を `internal/` に替えました。
`id-jag/issue-id-jag.test.ts` は、ID トークンを core の `generateIdToken()` で作っていました。
もともと `id-jag/test-helpers.ts` にあった `signTestJwt()` で、同じヘッダーの ID トークンを作るようにしました。

```diff lang="ts" title="packages/experimental/src/id-jag/issue-id-jag.test.ts（抜粋）"
 async function mintIdToken(overrides: Record<string, unknown>): Promise<string> {
   const nowSeconds = Math.floor(Date.now() / 1000);
-  return generateIdToken({
+  return signTestJwt({
+    header: { alg: 'RS256', typ: 'JWT', kid: idpKey.signingKey.keyId },
     payload: {
@@
     privateKey: idpKey.signingKey.privateKey,
-    keyId: idpKey.signingKey.keyId,
   });
 }
```

core が発行した ID トークンを experimental が受け付けることは、`apps/hono/src/oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.test.ts` と `tests/e2e/specs/xaa-id-jag.spec.ts` が確かめています。

### エラーの判定を、これまでと同じにする

experimental の機能は、写した関数が投げる `TokenError` と `IdTokenHintError` を捕まえて、自身のエラー（`IdJagError` など）に替えます。
捕まえるクラスは、core のクラスから、写したクラスに替わりました。

ID-JAG の発行は、`subject_token` のリフレッシュトークンを検証するときに、生成コードのリゾルバ（`refreshTokenResolver`、`authenticationSessionResolver`）を呼びます。
これまでは、リゾルバが core の `TokenError` を投げたときも、`invalid_request` に替えていました。
写したクラスの `instanceof` だけで判定すると、core の `TokenError` は替えずに投げられ、生成コードの `respondTokenError()` が、その `TokenError` のエラーコード（`invalid_grant` など）で応答します。
RFC 8693 は、無効な `subject_token` には `invalid_request` を返すよう求めています。

> If the request itself is not valid or if either the "subject_token"
> or "actor_token" are invalid for any reason, or are unacceptable
> based on policy, the authorization server MUST construct an error
> response, as specified in Section 5.2 of [RFC6749].  The value of the
> "error" parameter MUST be the "invalid_request" error code.
>
> — RFC 8693 §2.2.2

experimental は core を import しないので、core の `TokenError` を `instanceof` で判定できません。
core の `TokenError` は `name` に `'TokenError'` を入れるので、名前でも判定するようにしました。

```diff lang="ts" title="packages/experimental/src/id-jag/issue-id-jag.ts（resolveIdJagSubjectFromRefreshToken の catch）"
   } catch (error) {
-    if (error instanceof TokenError) {
+    if (isTokenError(error)) {
       throw invalidSubjectToken();
     }
     throw error;
   }
```

```ts title="packages/experimental/src/id-jag/issue-id-jag.ts"
/**
 * 例外が `TokenError` なら true を返す。
 *
 * core から写した `TokenError` の例外と、`name` が `'TokenError'` の例外を `TokenError` とみなす。
 * 生成コードのリゾルバが投げる core の `TokenError` は、写したクラスとは別のクラスなので、`instanceof` では判定できない。
 * experimental は core を import しないので、core の `TokenError` が付ける `name` で判定する。
 * こうすると、リゾルバが core の `TokenError` を投げたときも、写した関数が投げたときと同じく `invalid_request` で拒否できる（RFC 8693 §2.2.2）。
 *
 * @spec RFC 8693 §2.2.2
 */
function isTokenError(error: unknown): boolean {
  return error instanceof TokenError || (error instanceof Error && error.name === 'TokenError');
}
```

`issue-id-jag.test.ts` に、リゾルバが `name` の `'TokenError'` の例外を投げたときに `invalid_request` で拒否するテストと、ほかの例外をそのまま投げるテストを足しました。
`isTokenError()` を `instanceof` だけに戻すと、前のテストが落ちることを確かめました。

生成コードのリゾルバは、ID-JAG の発行から呼ばれるメソッド（`resolve`、`revokeTokensByGrantId`、`findSession`）で `TokenError` を投げません。
そのため、この判定が効くのは、利用者がリゾルバを差し替えて `TokenError` を投げたときだけです。
`IdTokenHintError` を捕まえるところ（`resolveIdJagSubject()`、`resolveIdJagActor()`）は、写した `validateIdTokenHint()` だけを呼び、リゾルバを呼ばないので、`instanceof` のままにしました。

採らなかった形は、写したクラスの `instanceof` だけで判定する形です。
試した最初の実装はこの形で、利用者が差し替えたリゾルバの `TokenError` への応答が、`invalid_request` から変わっていました。

### google-login の乱数を自分で持つ

google-login が core から使っていたのは、`nonce.ts` の `generateRandomString()` だけです。
同じ長さと文字の種類の nonce を作る関数を、google-login に足しました。

```diff lang="ts" title="packages/google-login/src/nonce.ts（抜粋）"
-import { generateRandomString } from '@maronn-openid-connect/core';
@@
+function generateNonce(): string {
+  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTE_LENGTH));
+  let binary = '';
+  for (const byte of bytes) binary += String.fromCharCode(byte);
+  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
+}
@@
-  const nonce = generateRandomString(NONCE_BYTE_LENGTH);
+  const nonce = generateNonce();
```

乱数は、core の `generateRandomString()` と同じく、Web Crypto の `crypto.getRandomValues()` で作ります。
base64url への符号化には `btoa()` を使うので、Node.js の API には頼りません。
32 バイトの乱数を base64url で符号化するので、nonce は 43 文字で、core で作っていたときと同じ長さと文字の種類になります。

### 依存を消す

experimental と google-login の `package.json` から、core の `peerDependencies` と `devDependencies` を消しました。
`vitest.config.ts` からは、core のソースを読む `alias` と、到達を計る `roots` の `packages/core/src` を消しました。

```diff lang="json" title="packages/experimental/package.json（packages/google-login/package.json も同じ）"
-  "peerDependencies": {
-    "@maronn-openid-connect/core": ">=0.14.1 <1.0.0"
-  },
   "devDependencies": {
     "@edge-runtime/vm": "^5.0.0",
-    "@maronn-openid-connect/core": "workspace:*",
```

`pnpm-lock.yaml` は、`pnpm install` で 2 つのパッケージの core の行が消えただけです。

experimental の tsconfig の DOM は、PR 1 で core の型宣言のために足したものです。
この PR の後は、写した関数がグローバルの `JsonWebKey` などを使うので、残しました。
コメントは、その理由に書き換えました。

### core を import しないことを lint で検査する

PR 1 の `.github/scripts/lint-core-imports.mjs` に、規則 `core-dependency` を足しました。
`packages/experimental/src` と `packages/google-login/src` のファイルが、core のパッケージ、そのサブパス、`packages/core` への相対パスを import しないことを検査します。
テストのファイルも検査します。
テストが core を import すると、写しではなく core を確かめることになるためです。

```js title=".github/scripts/lint-core-imports.mjs（抜粋）"
export function namesCore(path, specifier) {
  if (specifier === CORE_PACKAGE || specifier.startsWith(`${CORE_PACKAGE}/`)) return true;
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return false;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  return target === 'packages/core' || target.startsWith('packages/core/');
}
```

lint のテスト（`lint-core-imports.test.mjs`）に、import の宣言、re-export、`import()`、`require()`、型の `import('…')` のどの形でも拒否することと、`@maronn-openid-connect/core-extra` のように名前が core で始まるだけのパッケージを core とみなさないことを足しました。

### リリースの決まりを直す

`.github/scripts/verify-release-contract.mjs` から、core を peer にするパッケージの一覧（`CORE_DEPENDENT_PACKAGES`）と、peer の下限が次の core 以上であること、core の minor と major で experimental と google-login も同時にリリースすることの検査を消しました。
代わりに、experimental と google-login の `package.json` が core を書かないことを検査します。

```js title=".github/scripts/verify-release-contract.mjs（抜粋）"
export function assertDoesNotDependOnCore(packageJson) {
  const fields = DEPENDENCY_FIELDS.filter((field) => packageJson[field]?.[CORE] !== undefined);
  if (fields.length === 0) return;
  throw new Error(
    `${packageLabel(packageJson)} は ${CORE} を ${fields.join(', ')} に書いてはいけません。` +
      'このパッケージは core を使わずに npm へ出します。' +
      'core の関数が要るときは、experimental と同じく写しをパッケージの中に持ってください' +
      '（RELEASE.md「experimental と google-login は core に依存しない」）。',
  );
}
```

`DEPENDENCY_FIELDS` は、`dependencies`、`peerDependencies`、`devDependencies`、`optionalDependencies` の 4 つです。
`devDependencies` も見るのは、テストが core を使い始める入口になるためです。

`.changeset/config.json` の `onlyUpdatePeerDependentsWhenOutOfRange` は消しました。
この PR の後の `package.json` で、Changesets の `assembleReleasePlan` に core の minor と major の changeset を渡すと、このオプションの有無にかかわらず、上がるのは core だけでした。
core を peer にするパッケージが無くなり、このオプションが効く場面が無いためです。

`RELEASE.md` は、「core のインスタンスを 1 つに保つのは peerDependencies の役割」から「どのパッケージを単独でリリースできるか」までを、「experimental と google-login は core に依存しない」の節に書き直しました。
core も単独でリリースできるようになったので、表を直しました。
「core が 1.0.0 に到達したときの対応」の節と、トラブルシューティングの peer についての 3 行は消し、新しい検査のエラーの行を足しました。

changeset は、experimental と google-login の両方を patch で上げるものを、手で書きました（`.changeset/experimental-without-core.md`）。
PR の `changeset-coverage` の検査が、experimental にも changeset を求めるためです。
手で書いた experimental の changeset があるときは、main への push で changeset は自動で作られません。

### ドキュメントを直す

`packages/experimental/README.md` の「core とのバージョン関係」を「core との関係」に書き直し、写しを持つことと、アプリに同じ検証のコードが 2 つ入ることを書きました。
依存の向きの図は、experimental から core への矢印を禁止に替えました。
昇格した機能の移り先は、core から、CLI が生成するコードの `features/<機能名>/` に直しました。
`packages/google-login/README.md` と、ライブラリのドキュメントの experimental の `index.md`、`token-exchange.md`、`device-authorization-grant.md`、`guides/cli.md` の peer の説明も直しました。

インストールのコマンド（`pnpm add @maronn-openid-connect/core @maronn-openid-connect/experimental`）は、この PR では直していません。
生成コードが npm の core を使うのは PR 3 までなので、PR 3 で直します。

### 地図の解析で、名前が同じ関数の失敗を区別する

地図は、エンドポイントの処理の「失敗で終わる」選択に、呼び先から伝わる失敗を、エラーと投げる関数の名前で並べます（「`TokenError(invalid_grant)` で終わる（`requireRefreshToken` から）」）。
トークンエンドポイントは、`refresh_token` グラントで core の `requireRefreshToken()` を、ID-JAG の発行で写した `requireRefreshToken()` を呼ぶようになりました。
そのため、同じ名前の選択が 2 つでき、地図の検査（`two choices are named …`）でビルドが落ちました。
手順書の「確かめていないこと」に挙げていた、地図の到達を確かめる段で見つかったことです。

名前が重なるときだけ、関数の場所（関数の id の `#` より前）を名前に入れて区別するようにしました。

```ts title="packages/map-analysis/src/selections.ts（failureSelections の終わり）"
  const counts = new Map<string, number>();
  for (const selection of selections) counts.set(selection.name, (counts.get(selection.name) ?? 0) + 1);
  return selections.map((selection) => {
    const failure = selection.failure;
    if (failure === undefined || (counts.get(selection.name) ?? 0) < 2) return selection;
    return { ...selection, name: `\`${failure.error}\` で終わる（\`${placeOf(failure.from)}\` の \`${failure.name}\` から）` };
  });
```

名前が重ならない選択は、これまでと同じ名前のままです。
`packages/map-analysis/src/__tests__/flow.test.ts` に、core の関数と experimental の写しが同じ失敗を投げるときの名前のテストを足しました。

採らなかった形は次のとおりです。

- **写した関数の名前を変える**：写しが core と同じ文字列でなくなり、core を直したときに写しと比べにくくなります。
- **同じ名前の選択を一つにまとめる**：ID-JAG の発行と `refresh_token` グラントの、別々の道筋の一方が、地図から選べなくなります。

### 地図の変更メモを書く

地図の検査は、写した関数のうちエンドポイントに届く 36 の関数を、新しい関数として挙げ、説明を求めました。
そのうち、export しない 4 つの関数（`rsaSigningHashOf`、`ecSigningCurveOf`、`ecSigningAlgOfCurve`、`assertNoExternalKeyHeaders`）には、テストを変えない理由も求めました。
`apps/map/changes/experimental-without-core.md` に、写し元ごとの節と、`isTokenError()`、`resolveIdJagSubjectFromRefreshToken()`、google-login の 2 つの関数の節を書きました。

```md title="apps/map/changes/experimental-without-core.md（抜粋）"
## rsaSigningHashOf, ecSigningCurveOf, ecSigningAlgOfCurve

core と同じく export しない関数で、`resolveJwkSigningAlg()` と `importJwkForJwsVerification()` だけが呼ぶ。

テストを変えない理由: core と同じく、この関数だけを確かめるテストは無い。呼び出し元（`resolveJwkSigningAlg()`、`importJwkForJwsVerification()`）のテストを core から写して足したので、RSA と EC の鍵の `alg` を決めるテストと、鍵を読み込むテストがこの関数を通る。挙げたエンドポイントのテストは、呼ぶ関数が写しに替わっても振る舞いが同じなので、同じ期待で通る。
```

生成するコードは変わらないので、samples は生成し直していません。

## 検討事項

ケースはありません。
写したコードは core と同じ処理をし、エラーの判定もこれまでと同じにしたので、OP の振る舞いは変わらないためです。

## 合意

- 2026-12-19：気になる点が返された。google-login について、Node.js が無くても動かせる実装にしてほしい。google-login 自体は Node.js 無しでも動かせることを期待している。Next.js に固有の部分は Node.js があってもよいが、それ以外は基本的に Web 標準だけで動く想定である。

## 経緯

- PR #327 で、この方針を計画として書きました。
- PR #328 で、experimental が使う core の関数と型を `internal/` に写し、google-login の nonce を `node:crypto` で作り、2 つが core に依存しないことを lint とリリースの検査で確かめるようにしました。地図の解析も、名前が同じ関数の失敗を区別するように直しました。関数ごとの意図は `apps/map/changes/experimental-without-core.md` にあります。
- PR #328 で、Node.js が無くても動かせる実装にしてほしいと言われ、google-login の nonce を、`node:crypto` の `randomBytes()` ではなく Web Crypto の `crypto.getRandomValues()` で作る形に直しました。
- PR #329 で、core を `apps/hono/src/oidc-provider/core/` へ移したので、規則 `core-dependency` は、`packages/core` の代わりに、その場所と apps/nextjs の `_oidc-provider/core/` への相対パスを拒否するようにしました。このページの `namesCore()` のコードは、PR #328 のときのものです。
