# core を npm で配るのをやめ、生成コードに含める作業手順

## このページを読む目的

`@maronn-openid-connect/core` を npm で配るのをやめ、`maronn-oidc generate` が出力するコードに core を含めるための作業手順です。
読むと、core の提供をやめると何を直す必要があるか、どの順でどのファイルを変えるかが分かります。
PR 1 から PR 4 までの段を実装しました。
PR 3 は、人の求めで作り直しました（「判断してほしいこと」の 1）。

## 判断してほしいこと

判断は残っていません。
2026-12-19 の会話で、人が次の 3 つを決めました。

1. core はパッケージとして残さない。`packages/core` を消し、core のソースを `apps/hono/src/oidc-provider/core/` に置く。
   最初は、`packages/core` を private な生成元として残すと決め、PR 3 をその形で実装しました。
   その後の会話で、人は「coreを残したままにするの視認性悪いな。初手で実はcoreはprivateリポジトリで、ビルドのタイミングで差し替えてますなんて気づかないよ。」と言い、experimental と google-login を core から切り離したので「coreをライブラリとして残しておかない方がいい気がしてきた。そこら辺含めて再検討して。」と求めました。
   考え直した形（「変えた後の形」）を示すと、人は「その方針で作ってよい」と答えました。
2. google-login も experimental と同じ扱いにする。npm に残し、core を使わない。
3. 生成コードを更新する手段（変えていないファイルだけを上書きする。PR 4）を、同じリリースに入れる。

## 前提

2026-12-19 の会話で、人が次のように言いました。

- core は npm で配るのをやめ、CLI が生成するコードに含める。利用者が core のコードも触れるようにしたい。
- experimental は npm で公開し続ける。外せない要件である。
- experimental にある機能は、experimental に置いたままにする。`features/` へ移さない。
- experimental は core を使わず、core に依存しない。core と重複する実装を持つことは許す。
- ビルドのときに core を experimental へ写すような、複雑な処理は入れない。
- experimental には、依存パッケージを持つ機能も入れられるようにしたい。
- core の提供をやめることで直す必要が出る部分は、直す。
- まだ実装しない。

## 大きな不都合は見つかっていません

core を npm で配るのをやめても、OP の振る舞いは変わりません。
直す必要があるのは、次の 4 か所です。

- CLI：apps/hono に置いた core のソースを、ほかのファイルと一緒に生成物に写す（PR 3）。
- core：2 つのファイルの型の取り方を直す（PR 1）。
- experimental：core から使っていた関数を、自分の中に持つ（PR 2）。
- google-login：core から使っていた関数 1 個を、自分の中に持つ（PR 2）。

変えた後に残る制約は、次の 4 つです。

- experimental を使う利用者のアプリには、同じ検証のコードが 2 つ入る。生成物の `core/` と、experimental の中の写しである。
- 利用者が生成物の `core/` を変えても、experimental の中の検証は変わらない。たとえば、リフレッシュトークンの検証を変えても、ID-JAG がリフレッシュトークンを `subject_token` として受け取るときの検証は元のままである。
- core の関数を直したときは、experimental の写しも直すかを、人が確かめる必要がある。
- `npm audit` と Dependabot は、生成物の中の core を検出しない。

## 調べたこと

### experimental が core から使うもの

`packages/experimental/src` のテスト以外のファイルは、core から関数とクラスを 13 個、型を 10 個 import しています。

| core の関数、クラス | 使うファイル |
| --- | --- |
| `generateRandomString` | `device-authorization-grant/device-authorization-request.ts`、`device-authorization-grant/verification.ts`、`id-jag/issue-id-jag.ts` |
| `sanitizeErrorDescription` | `device-authorization-grant/errors.ts`、`id-jag/errors.ts`、`wag-draft-02/errors.ts`、`token-exchange/token-exchange-request.ts` |
| `isPublicTokenClient` | `id-jag/issue-id-jag.ts`、`id-jag/redeem-id-jag.ts`、`token-exchange/token-exchange-request.ts` |
| `extractAlgorithmParamsFromJwk` | `id-jag/redeem-id-jag.ts` |
| `importJwkForJwsVerification` | `wag-draft-02/redeem-wag-draft-02.ts` |
| `validateIdTokenHint`、`IdTokenHintError` | `id-jag/issue-id-jag.ts` |
| `resolveRefreshToken`、`validateRefreshTokenUnused`、`validateRefreshTokenClient`、`validateRefreshTokenExpiration`、`validateRefreshTokenSession`、`TokenError` | `id-jag/issue-id-jag.ts` |

型は `AccessTokenInfo`、`AccessTokenResolver`、`AuthenticationSessionResolver`、`Jwk`、`JwkSet`、`RefreshTokenInfo`、`RefreshTokenResolver`、`SigningKey`、`TokenClientInfo`、`TokenRequestParams` の 10 個です。

この 13 個が動くのに要るコードは、内部で呼ぶ補助関数を含めて 483 行でした（型とコメントを除く。esbuild で、13 個が使うコードだけを残して数えました）。
core の全体を同じ数え方で数えると 4,345 行なので、その約 11% です。
元のファイルは `crypto-utils.ts`、`id-token.ts`、`refresh-token-grant.ts`、`client-auth.ts`、`token-error.ts`、`error-utils.ts` の 6 つです。

experimental のテストは、5 つのファイルが core を import しています。
使っているのは、上と同じ型と、`id-jag/issue-id-jag.test.ts` が ID トークンを作るのに使う `generateIdToken` です。

experimental が生成コードへ投げるエラーは、experimental 自身のクラス（`IdJagError`、`TokenExchangeError`、`DeviceAuthorizationError`、`DeviceVerificationError`）です。
core のエラー（`TokenError`、`IdTokenHintError`）は、experimental の中で捕まえて、自身のエラーに替えています。
そのため、experimental が core の写しを持っても、生成コードのエラーの判定は変わりません。

### google-login が core から使うもの

`packages/google-login/src/nonce.ts` が `generateRandomString` を 1 か所で呼んでいます。
ほかに core の import はありません。

### 変えた後に近い形で試した結果

リポジトリの外で、次の形を試しました。

- experimental：core を import する代わりに、experimental の中に置いた core の写しを使う。
- google-login：`generateRandomString` を、google-login の中の、Web Crypto の `crypto.getRandomValues()` で乱数を作る関数に替える。
- 4 つのサンプル：core のソースを生成物の `core/` に置き、`@maronn-openid-connect/core` の import を相対パスに書き換える。experimental と google-login は、core に依存しないパッケージとして入れる。

結果は次のとおりです。

- experimental のテストは、437 件すべてが通りました。テストは `packages/core` を使い、テストされるコードは experimental の中の写しを使う組み合わせです。
- 4 つのサンプル（`hono-cloudflare`、`express-flyio`、`fastify-flyio`、`nextjs-vercel`）の型検査は、エラー 0 件で通りました。
- `express-flyio` は起動し、`/device_authorization` が 200 で `device_code` を返しました。その `device_code` の `/token` は 400 の `authorization_pending` を、誤った `client_secret` の `/token` は 401 の `invalid_client` を返しました。

試したときは、core の全ファイルを experimental の中に写しました。
手順では、使う関数だけを写します。

### core を写すと、利用者の tsconfig で型検査される

今の core は、自分の `tsconfig.json` でビルドした `dist/` を配っています。
ソースを生成物に写すと、core のファイルは利用者の `tsconfig.json` で型検査されます。
試したときは、次のエラーが出ました。

- `packages/core/src/crypto-utils.ts` と `packages/core/src/signing-key.ts` が、型を `node:crypto` の `webcrypto` から取っている。Node の型を入れていない `samples/hono-cloudflare` で、`Cannot find name 'node:crypto'` になる。
- 同じ型のせいで、DOM の型を入れている `samples/express-flyio` と `samples/nextjs-vercel` で、`crypto.subtle.importKey('jwk', ...)` がオーバーロードに合わない。

`webcrypto.JsonWebKey` などをグローバルの型（`JsonWebKey` など）に替えると、どちらも消えました。

## 変えた後の形

| パッケージ | 今 | 変えた後 |
| --- | --- | --- |
| `@maronn-openid-connect/core` | npm で公開する | パッケージを消す。ソースは `apps/hono/src/oidc-provider/core/` に置き、CLI が生成物の `core/` に写す |
| `@maronn-openid-connect/cli` | npm で公開する。core に依存しない | npm で公開する。テンプレートに core のソースを含む |
| `@maronn-openid-connect/experimental` | npm で公開する。core を peer で参照する | npm で公開する。core を使わない |
| `@maronn-openid-connect/google-login` | npm で公開する。core を peer で参照する | npm で公開する。core を使わない |

生成物は次の形になります（Hono、Express、Fastify の場合）。
Next.js は `_oidc-provider/core/` に置きます。

```
oidc-provider/
├── core/                 # apps/hono/src/oidc-provider/core の写し。利用者が変えられる
├── endpoints/            # '../core/index.js' のように相対パスで core を import する
├── features/
│   └── id-jag/           # core/ と、npm の @maronn-openid-connect/experimental/id-jag を import する
└── ...
```

core は `core/` の下に置きます。
生成物の直下には、core と同じ名前の `client-auth.ts` と `client-jwks-uri.ts` がすでにあるためです。

リポジトリの中では、core を次のように置きます。

- apps/hono は、core を `./core/index.js` のように相対パスで import する。生成物の `oidc-provider/` と同じ形である。
- core のファイルどうしの import は、拡張子を付けずに書く。apps/nextjs をビルドする Turbopack は、`./x.js` を `x.ts` に解決しないためである。Hono、Express、Fastify の生成物では、CLI が `.js` を付ける。
- apps/nextjs は、`src/app/_oidc-provider/core/index.ts` の 1 ファイルだけを持ち、apps/hono の core を re-export する。Next.js の生成物では、CLI がこのファイルの代わりに core のファイルを置く。
- core のテストは、apps/hono の Vitest の project の 1 つとして、`edge-runtime` で走る。

## 手順

手順を 4 つの段に分けます。
PR 1 と PR 2 の段は、それぞれ PR（#327、#328）にして、main にマージしました。PR 3 と PR 4 の段は、1 つの PR（#329）にまとめます。
どの PR の後も、main はビルドとテストが通る状態になります。

### 始める前に：台帳の記録を作る

`skills/ledger/SKILL.md` に従い、対応の記録を 1 つ作り、下の PR ごとに実装方針の記録を置きます。
対応の名前は `generate-core` です（`apps/ledger/src/content/docs/generate-core/`）。
人が決めたことは、対応の記録の合意として、`pnpm ledger:agree generate-core` で記録しました。
ケースにはしていません。
ケースは OP の振る舞いを一つ決めた検討事項で、根拠の条文を引く記録ですが、人が決めたことは OP の振る舞いではなく、引く条文も無いためです。
合意は、人が会話で言ったことだけを `pnpm ledger:agree` で記録します。

### PR 1：core のソースを、写しても型検査が通る形にする

利用者に見える変更はありません。

1. `packages/core/src/crypto-utils.ts` と `packages/core/src/signing-key.ts` から `import type { webcrypto } from 'node:crypto'` を消し、`webcrypto.<型>` をグローバルの型に替える。
2. `packages/core/tsconfig.json` の `lib` に DOM を足し、`types` から Node の型を外す（実装した形）。
   - グローバルの `JsonWebKey` などは DOM にあり、Node の型には無い。WebWorker には `EcKeyAlgorithm` と `RsaHashedKeyAlgorithm` が無く、型検査が通らなかった。
   - DOM で増えるのは Web 標準の API の型だけである。`document` のようにブラウザにしか無い API を core が使うと、edge-runtime で走る core のテストが落ちる。
   - Node の型を外すと、core が Node の API（`Buffer` など）を使ったときに、core の型検査で落ちる。外した後も core の型検査は通った。
3. `packages/experimental/tsconfig.json` の `lib` にも DOM を足す（実装で足した手順）。core の型宣言の `JsonWebKey` などが experimental で解決されないと、それらを引数に取る core の関数に何を渡しても型検査が通ってしまうためである。PR 2 の後も、experimental に写した core の関数がグローバルの型を使う。
4. `packages/core/src` のテスト以外のファイルが、写される core のファイルだけを相対パスで import することを、lint で検査する（`.github/scripts/lint-core-imports.mjs`。`pnpm run lint` で走る）。写した core が、生成物の中だけで閉じるようにするためである。`/// <reference ...>` も検査する。
5. `apps/map/changes/core-source-types.md` に、型だけを替えた関数の説明と、テストを変えない理由を書く（実装で足した手順）。地図は、引数と戻り値の型や `as` の型を変えた関数も変えた関数として数え、エンドポイントに届く 6 個に説明を求めた。

確かめ方：`pnpm --filter @maronn-openid-connect/core test`、`pnpm run typecheck`、`pnpm run lint`、`pnpm run test:map-job`。`tsc` が出力する core の JavaScript は、変える前とバイト単位で同じになる。

### PR 2：experimental と google-login が core を使わないようにする

core は、この PR の後も npm に残ります。
experimental の関数の名前、引数、export は変えません。
生成コードも変わらないので、samples の再生成は要りません。

1. `packages/experimental/src/internal/` を作り、上の表の 13 個を、内部で呼ぶ補助関数、JSDoc、core にあるテストと一緒に写す。`internal/` は `package.json` の `exports` に足さない。
   - 実装した形：写し元と同じ名前のファイル（`crypto-utils.ts`、`id-token.ts`、`refresh-token-grant.ts`、`client-auth.ts`、`token-error.ts`、`error-utils.ts`）に、関数を JSDoc ごと写した。experimental の機能は、入口の `internal/index.ts` から import する。各ファイルの先頭に、写し元と、core を直したときに写しも直すかを確かめることを書いた。
   - テストは、core のテストのファイルのうち、写した関数のテストを、同じ名前のファイル（`crypto-utils.test.ts`、`id-token.test.ts`、`id-token-hint-steps.test.ts`、`token-request.test.ts`、`token-request-steps.test.ts`、`client-auth-steps.test.ts`、`error-utils.test.ts`）に写した。テストが署名に使う core の `sign()`、`signJwt()`、`generateIdToken()`、`exportPublicJwk()` は写さず、テスト用の関数を `internal/test-helpers.ts` に置いた。
   - 写したテストの分だけ、CI で同時に走るテストが重くなった。4 つのフレームワークのコードを生成する CLI の最初のテストが、vitest の既定の制限 5 秒を超えて落ちたので（main では 2.1 秒、この段では 5.3 秒と 7.4 秒）、`packages/cli/vitest.config.ts` の `testTimeout` を 30 秒にした。
2. core の型 10 個を、experimental の中に定義する。
   - 実装した形：core の `jwks.ts`、`signing-key.ts`、`token-request.ts`、`userinfo.ts`、`authentication-session.ts` から、10 個の型と、それらが参照する型（`ClientAuthMethod`、`ClaimsParameter` など）を、同じ形で写した。
3. core を import している 9 つのファイルの import を、`internal/` に替える。
4. テストの 5 つのファイルの import を、experimental の中の型に替える。`id-jag/issue-id-jag.test.ts` の `generateIdToken` は、テスト用に ID トークンに署名する関数に替える。
   - core が発行した ID トークンを experimental が受け付けることは、`apps/hono/src/oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.test.ts` と `tests/e2e/specs/xaa-id-jag.spec.ts` が、今も確かめている。
   - 実装した形：`generateIdToken` の代わりに、`id-jag/test-helpers.ts` にあった `signTestJwt()` で、同じヘッダー（`alg`、`typ`、`kid`）の ID トークンを作る。
5. `packages/experimental/package.json` の `peerDependencies` と `devDependencies` から core を消す。`packages/experimental/vitest.config.ts` から、core の `alias` と、`roots` の `packages/core/src` を消す。
6. `packages/google-login/src/nonce.ts` の `generateRandomString` を、google-login の中の関数に替える。`packages/google-login/package.json` の `peerDependencies` と `devDependencies` から core を消し、`packages/google-login/vitest.config.ts` から core の `alias` を消す。
   - 実装した形：Web Crypto の `crypto.getRandomValues()` で 32 バイトの乱数を作り、`btoa()` で base64url に符号化する `generateNonce()` を足した。初めは `node:crypto` の `randomBytes()` で作っていたが、人が、Node.js が無くても動かせる実装にしてほしいと言ったので直した。google-login の `id-token.ts` の `google-auth-library` と、`redirect-credential.ts` の `node:crypto` は、この作業の前からあり、替えていない。
7. experimental と google-login のファイルが core を import しないことを、lint で検査する。
   - 実装した形：PR 1 の `.github/scripts/lint-core-imports.mjs` に、規則 `core-dependency` を足した。`packages/experimental/src` と `packages/google-login/src` のファイルが、テストも含めて、core のパッケージと `packages/core` への相対パスを import しないことを検査する。
8. リリースの決まりを直す。
   - `.github/scripts/verify-release-contract.mjs` の `CORE_DEPENDENT_PACKAGES` と、peer の下限、core の minor と同時のリリースを確かめる検査を消し、テストを直す。
   - 実装で足した手順：代わりに、experimental と google-login の `package.json` が、`dependencies`、`peerDependencies`、`devDependencies`、`optionalDependencies` のどれにも core を書かないことを検査する（`assertDoesNotDependOnCore`）。
   - `RELEASE.md` の「core のインスタンスを 1 つに保つのは peerDependencies の役割」から「どのパッケージを単独でリリースできるか」までを書き直す。「core が 1.0.0 に到達したときの対応」と、トラブルシューティングの peer についての 3 行も消した。
   - `.changeset/config.json` の `onlyUpdatePeerDependentsWhenOutOfRange` が、peer の参照が無くなった後も要るかを確かめる。
   - 確かめた結果：この PR の後の `package.json` で、Changesets の `assembleReleasePlan` に core の minor と major の changeset を渡すと、このオプションの有無にかかわらず、上がるのは core だけだった。要らないので消した。
9. ドキュメントを直す。
   - `packages/experimental/README.md`：peerDependency の説明、インストールのコマンド、依存の向きの図、昇格した機能の移り先。
   - `packages/google-login/README.md`。
   - `docs/library-document/src/content/docs/experimental/` の 5 ページ。
   - 実装した形：peer の説明、依存の向きの図、昇格した機能の移り先を直した。直したのは、experimental の `index.md`、`token-exchange.md`、`device-authorization-grant.md` と、`guides/cli.md` の experimental の説明である。インストールのコマンド（`pnpm add @maronn-openid-connect/core @maronn-openid-connect/experimental`）は、生成コードがまだ npm の core を使うので、PR 3 で直す。
10. `apps/map/changes/` に、experimental の関数が呼ぶ先が core から `internal/` に変わったことと、その意図を書く。
   - 実装で足した手順：地図の解析（`packages/map-analysis/src/selections.ts`）を直した。トークンエンドポイントの「失敗で終わる」選択に、core の関数と、experimental の同じ名前の写しから伝わる失敗が、同じ名前で 2 つずつ並び、地図の検査で落ちたためである。名前が重なるときだけ、関数の場所（`core:refresh-token-grant.ts` など）を名前に入れる。
11. google-login の changeset を書く。experimental の changeset は、`packages/experimental/src` が変わるので自動で作られる。
   - 実装した形：experimental と google-login の両方を patch で上げる changeset を、手で書いた（`.changeset/experimental-without-core.md`）。PR の `changeset-coverage` の検査は、experimental にも changeset を求める。手で書いた experimental の changeset があるときは、自動の changeset は作られない。

PR 2 で確かめたこと：使う関数だけを写した形で、experimental のテストが通った（手順書を書くときに試したのは、core の全ファイルを写した形だった）。
呼び先が `internal/` に変わった後の地図の到達は `pnpm run test:map-job` で確かめ、10 の手順で地図の解析を直した。

確かめ方：`pnpm run lint`、`pnpm run typecheck`、各パッケージのテスト、`pnpm --filter @maronn-openid-connect/cli test:matrix`、`pnpm run test:supply-chain`、`pnpm run test:map-job`、`pnpm run test:e2e`。

### PR 3：CLI が core を生成し、core のパッケージを消す

PR 3 は、`packages/core` を private な生成元として残す形で一度実装し、人の求めで作り直した（「判断してほしいこと」の 1）。
下の 1〜12 は、最初の形の手順と、そのとき実装した形である。
作り直した形では、次のように変わった。

- core の場所：`packages/core/src` を `apps/hono/src/oidc-provider/core/` へ移し、`packages/core` を消した。core のテストも一緒に移し、apps/hono の Vitest の project `core` として `edge-runtime` で走らせる。
- 型検査：core のソースは `apps/hono/tsconfig.core.json` で検査する。Node の型を読まず、DOM の型を読む（PR 1 の `packages/core/tsconfig.json` と同じ）。core のテストは、`packages/core` にあったときと同じく型検査しない。型の合わない値を渡すテストが残っているためである。
- import：apps/hono は core を相対パスで import する。core のファイルどうしの import は拡張子を付けない。型の `import('./userinfo.js')` だけは `.js` を残し、生成物を変えないようにした。apps/nextjs は `src/app/_oidc-provider/core/index.ts` で apps/hono の core を re-export する。`.github/scripts/lint-core-imports.mjs` に、この 3 つを守る規則（`core-import-extension`、`core-import-type-extension`、`core-reexport`）を足した。
- CLI：`extract.json` の `libraries.core` は、`package` も `output` も持たず、`directory` で apps/hono の core を指す。Hono、Express、Fastify の生成物では、core はほかのファイルと一緒に `core/` に入る。Next.js の生成物では、`frameworks.nextjs.libraries` の指定で、re-export のファイルの代わりに apps/hono の core のファイルを `_oidc-provider/core/` に置く（`generate.ts` の `withLibraries()`）。最初の形にあった、core のパッケージ名の書き換えと `templates/core/` は消した。CLI のビルドは、core を Hono のソースと一緒に `templates/hono/oidc-provider/core/` に写す。
- 生成物：作り直す前と同じである。4 つの samples を生成し直しても、差分は出なかった。
- 地図とテストの画面：core の根の名前 `core` と、関数の id（`core:<ファイル>#<名前>`）は変えていない。地図の解析は、base の側を fork point の `extract.json` の根で読み（`packages/map-analysis/src/changes.ts` の `rootsAt()`）、変更の履歴は、移す前の場所の core も読む（`history.ts` の `historyRoots()`）。git の rename の対応は、根のパスに限って求める。samples に同じ内容の core の写しがあり、根の外の写しが rename の相手に選ばれるためである。これで、移した core の関数は、地図で足した関数にも変えた関数にも数えられない。テストの画面の差分（`packages/test-catalog/src/build.ts` の `readBaseCatalog()`）も、base の側のテストのファイルを同じ根で選び、名前を変えたファイルのテストを、移した先の同じテストと対にする。作業ツリーの根で選ぶと、移す前の core のテスト 1,663 件がどの根にも入らず、足したテストに数えられたためである（実装で足した手順）。
- 検査：`verify-release-contract.mjs` の検査を、core という名前のパッケージが無いこと（`assertNoCorePackage`）と、どのパッケージも core に依存しないこと（`assertNoPackageDependsOnCore`。apps と samples も見る）に替えた。`verify-changeset-coverage.mjs` は、`package` を持たないライブラリ（core）の変更に cli の changeset を求める。`lint-function-docs.mjs`、`packages/test-reach`、`codecov.yml` の関数カタログのディレクトリから `packages/core/src` を消した。core は `apps/hono/src/oidc-provider` の中にあるためである。`scripts/audit-wiring.mjs` は、パッケージの無いライブラリの `package.json` を読まず、地図の解析と同じくライブラリの根を先に照らす。
- changeset：experimental と google-login の JSDoc からも、core のパッケージの名前を消した。最初の形で 2 つを patch で上げるために書いた changeset（`.changeset/readme-without-core.md`）に、JSDoc のことを足した。
- PR：PR 1 と PR 2 が main にマージされ、PR 3 と PR 4 の PR（#329）の base は main になった。
1. `packages/cli/extract.json` の `libraries.core` に、生成物へ写すことと、置き先のディレクトリ（`core`）を書く。
2. `packages/cli/src/extract/collect.ts` で、core のソース（テストと `test-helpers.ts` を除く）を `templates/` に写す。公開する CLI には `packages/core` が無いためである。
   - 実装した形：`extract.json` の `libraries` のうち `output` を持つものを `templates/<名前>/` に写す。core は 36 ファイルになった。`generate` は、リポジトリの中では `packages/core/src` を、公開した CLI では `templates/core/` を読む（`templates.ts` の `readOutputLibraryFiles()`）。
3. `packages/cli/src/generate.ts` の `extractProvider()` を変える。
   - 写すファイルに core のファイルを足す。
   - `mapSpecifiers()` の中で `CORE_PACKAGE` を `corePackageName` に替えている箇所（`packages/cli/src/generate.ts:163`）を、出力の `core/index.ts` への相対パスに替える。
   - core のファイルも同じ書き換えに通す。Next.js の配置では、ほかのファイルと同じく拡張子の無い import にする。
   - `corePackageName` のオプション（`packages/cli/src/generator.ts`）を消す。
   - 実装した形：core のパッケージ名を、出力の `core/index.ts` への相対パスに替える。相対パスの書き方は、apps のファイルの相対 import と同じ `outputSpecifier()` に切り出した。core のファイルは `libraryFilesForOutput()` が `core/` の下に書き、相対 import の書き方だけを配置に合わせる。Hono、Express、Fastify の `core/` は `packages/core/src` と同じ内容で、Next.js の `_oidc-provider/core/` は import の `.js` だけが除かれる。
4. `packages/cli/src/index.ts` の `INSTALL_COMMANDS` と、生成の後に表示される案内から core を消す。`packages/cli/src/registry.ts` のコメントも直す。
5. `maronn-oidc explain` と関数カタログが、core の関数を生成物の `core/` のファイルとして示すかを確かめ、必要なら直す。
   - 確かめた結果：`explain fn verifyClientSecret` は `core client-auth.ts:368` と示す。生成物の `core/client-auth.ts` の同じ行で、Next.js の配置でも行は変わらない。カタログは地図とテストの画面も読むので、所在の形は変えず、`packages/cli/README.md` と `guides/cli.md`、`guides/core.md` に読み方を書いた。
   - PR 2 から、core と experimental の `internal/` に同じ名前の関数が 39 あり、`explain fn generateRandomString` は `fn core:generateRandomString` のように root を付けるよう求める。Hono と Next.js に同じ名前の関数があるときと同じなので、変えていない。
6. `packages/cli/scripts/test-matrix.mjs` の `paths` から core を消し、core のパッケージを解決できない状態で生成物の型検査が通ることを確かめる。`packages/cli/src/__tests__/cli.test.ts` に、生成物が `core/` を持ち、`@maronn-openid-connect/core` を import しないことのテストを足す。
   - 実装で足した手順：`packages/cli/src/__tests__/output-libraries.test.ts` を足し、例のライブラリで、2 つの配置の import の書き方と、生成を止める 3 つの場合（`index.ts` が無い、ライブラリの外を import する、apps のファイルが `core/` の下に来る）を確かめた。
7. `packages/core/package.json` に `private: true` を足し、`publishConfig` を消す。`build` と `exports` は残す。apps と `packages/live-op` が、今のままパッケージ名で import するためである。
8. `.github/scripts/verify-changeset-coverage.mjs` を、`packages/core/src` の変更に cli の changeset を求めるように直す。core の変更が、cli の出荷物の変更になるためである。
9. `.github/scripts/verify-release-contract.mjs` に、core が private であることと、公開するパッケージが core を `dependencies` と `peerDependencies` に持たないことの検査を足す。`RELEASE.md` と `.github/workflows/release.yml` のコメントから、core の公開の説明を消す。
   - 実装した形：`assertCoreIsPrivate` と `assertPublishedPackagesDoNotDependOnCore` を足した。後者は `optionalDependencies` も見る。`RELEASE.md` には「core は npm へ出さない」の節を足した。
10. samples を直す。
    - `samples/*/package.json` の `dependencies` から core を消し、`build`、`launch`、`test` のスクリプトから core の `--filter` だけを消す。experimental と google-login のビルドは残す。
    - `pnpm --filter "./samples/*" run generate` で再生成する。
    - `samples/hono-cloudflare/scripts/deploy-cloudflare.sh` と `samples/nextjs-vercel/scripts/deploy-vercel.sh` が core をビルドしている箇所と、`samples/nextjs-vercel/README.md` の core の説明を直す。
    - 実装で足した手順：samples が手で書いた `src/app.ts`（hono-cloudflare、express-flyio、fastify-flyio）と `src/signing-keys.ts`（nextjs-vercel）の core の import を、生成物の `core/` に向けた。express-flyio と fastify-flyio の Dockerfile のコメントも直した。
    - 実装で足した手順：`tests/conformance/fapi2/compose.yaml` から試験用コンテナへの core のマウントを、`tests/conformance/fapi2/run.sh` から core のビルドを消した。生成した OP が `core/` を持つためである。`.github/workflows/ci.yml` の、build を typecheck より前に置く理由のコメントも直した。
11. ドキュメントを直す。
    - `README.md`、`AGENTS.md` の「置き場所」、`packages/core/README.md`、`packages/cli/README.md`。
    - `docs/library-document/src/content/docs/` のうち、core の import かインストールを書いているページ。`guides/core.md` は、生成物の `core/` の説明に書き直す。`introduction.md` と `quick-start.md` のインストールのコマンドから core を消す。
    - 実装で足した手順：`packages/experimental/README.md` と `packages/google-login/README.md` のインストールのコマンドと core の説明、`docs/fapi2-ledger.md` の依存の説明も直した。2 つの README は npm の出荷物なので、experimental と google-login を patch で上げる changeset を書いた。2 つのパッケージのソースのコメント（「`@maronn-openid-connect/core` とは別 package」など）は、誤りではないので変えていない。
12. cli の changeset を書く。以前の CLI で生成した OP は、npm にある core 0.14.1 のままで動き続けること、新しい CLI で生成し直すと `core/` が生成されることを書く。

変えないもの：`apps/hono`、`apps/nextjs`、`packages/live-op`、`apps/map`、`apps/tests`、`packages/map-analysis`、`packages/test-catalog` は、今のまま `packages/core` をパッケージ名かソースの場所で読みます。
`.github/workflows/ci.yml` と `.github/scripts/map-job.mjs` の core のビルドも残します。
作り直した形では、これらも core を新しい場所から読むように直し、`ci.yml` と `map-job.mjs` の core のビルドを消した。

PR 3 で確かめたこと：Next.js の `next build` が、写した core の import を解決できた（`samples/nextjs-vercel` を生成し直した後）。手順書を書くときに確かめたのは、`tsc` の型検査だけだった。
作り直した形でも、apps/nextjs の `next build` が、re-export を通して apps/hono の core を解決できた。

確かめ方：PR 2 と同じコマンドに加えて、`pnpm run test:e2e:samples` と、`tests/conformance` の認定計画。

### PR 4：生成コードを更新する手段を足す

1. `.maronn-openid-connect.json` に、生成したファイルごとのハッシュを記録する。
   - 実装した形：`files` に、生成するファイルごとの SHA-256 を、出力先からのパスをキーにして、パスの順に記録した。ハッシュは改行を LF にそろえて計算する。`db/instance.ts` は記録しない。
2. `generate` が、利用者が変えていないファイルだけを上書きし、変えたファイルを一覧で示すオプションを足す。
   - 実装した形：人は、利用者が変えたファイルを上書きせずに一覧で示すことと、後方互換のための扱いは要らないことを答えた。オプションの名前への答えは無かったので、推した `--update` にした。ハッシュの記録が無いファイルは、生成する内容と違えば残す。新しい版が生成しなくなったファイルには触れない。`--force` とは一緒に使えない。
3. `packages/cli/README.md` の「既存ファイルの上書き保護」に、core の修正を取り込む手順を書く。
   - 実装した形：「既存ファイルの上書き保護」の次に、「生成し直して修正を取り込む（--update）」の節を足した。ドキュメントサイトの CLI のガイドに「Updating Generated Code」を足し、core のガイドと DPoP のガイドの、`--force` で生成し直す案内を `--update` に替えた。

### リリースの後に人がすること

- npm で `@maronn-openid-connect/core` を非推奨にする（`npm deprecate`）。案内の文には、新しい CLI で生成し直すと core が生成物に入ることを書く。
- npmjs.com の Trusted Publisher の設定から core を外す。

## 既存の利用者への影響

- 以前の CLI で生成した OP は、npm の core 0.14.1 のままで動き続けます。core の新しい版は出ません。
- experimental と google-login は、生成し直さなくても新しい版に上げられます。関数の名前、引数、export が変わらないためです。
- 新しい CLI で生成し直すと、`core/` が生成され、`package.json` から core を外せます。

## 確かめていないこと

- `exactOptionalPropertyTypes` のように、core の tsconfig（`apps/hono/tsconfig.core.json`）より厳しい設定を持つ利用者の `tsconfig.json` での型検査。今の生成コードのステップも同じ条件です。
- core のテストの型検査。`packages/core` にあったときからしておらず、型の合わない値を渡すテストが残っています。`apps/hono/tsconfig.json` は、core のテストを型検査から除いています。
