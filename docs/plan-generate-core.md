# core を npm で配るのをやめ、生成コードに含める作業手順

## このページを読む目的

`@maronn-openid-connect/core` を npm で配るのをやめ、`maronn-oidc generate` が出力するコードに core を含めるための作業手順です。
読むと、experimental と google-login が core の何を使っているか、その依存をどう外すか、どの順でどのファイルを変えるかが分かります。
この手順は、まだ実装していません。

## 判断してほしいこと

1. `packages/core` を、private な生成元としてリポジトリに残す形でよいか。
   apps、地図、テストの画面の道具は、今のまま `packages/core/src` を読めます。
   `packages/core` を無くして apps/hono と apps/nextjs に同じファイルを置く形は、約 12,000 行が二重になるので推しません。
2. ID トークンとリフレッシュトークンの検証を experimental に二重に持たず、その検証を呼ぶ 3 つの関数を生成コードへ移す形でよいか。
   二重に持つのは、小さい関数 5 個だけにします（下の「experimental が core から使うもの」）。
3. google-login も experimental と同じ扱い（npm に残し、core への依存を外す）でよいか。
4. 生成コードを更新する手段（PR 4）を、同じリリースに入れるか。
   入れないと、core の修正を既存の利用者へ届ける方法が、`--force` での上書きだけになります。

## 前提

2026-12-19 の会話で、人が次のように言いました。

- experimental は npm で公開し続ける。外せない要件である。
- experimental には、依存パッケージを持つ機能も入れられるようにしたい。CLI に入れる条件より緩くする。
- experimental のコードは CLI に含めない。
- core は、CLI で生成したときにコードとして出力し、利用者が触れるようにしたい。
- experimental が core をあまり使っていなければ、多少の二重実装を許して、core を消す方向にしたい。
- まだ実装しない。

「experimental のコードは CLI に含めない」は、次のように読み取りました。
experimental のソースは生成物に写さず、`--enable id-jag` などで生成する配線が npm の experimental を import する今の形を保ちます。

## 調べたこと

### experimental が core から使うもの

`packages/experimental/src` のテスト以外のファイルは、core から関数とクラスを 13 個、型を 10 個 import しています。

| core の関数、クラス | 使うファイル | 本体の行数 | 外し方 |
| --- | --- | --- | --- |
| `generateRandomString` | `device-authorization-grant/device-authorization-request.ts`、`device-authorization-grant/verification.ts`、`id-jag/issue-id-jag.ts` | 5 | experimental に写す |
| `sanitizeErrorDescription` | `device-authorization-grant/errors.ts`、`id-jag/errors.ts`、`wag-draft-02/errors.ts`、`token-exchange/token-exchange-request.ts` | 13 | experimental に写す |
| `isPublicTokenClient` | `id-jag/issue-id-jag.ts`、`id-jag/redeem-id-jag.ts`、`token-exchange/token-exchange-request.ts` | 3 | experimental に写す |
| `extractAlgorithmParamsFromJwk` | `id-jag/redeem-id-jag.ts` | 29 | experimental に写す |
| `importJwkForJwsVerification` | `wag-draft-02/redeem-wag-draft-02.ts` | 42 | experimental に写す |
| `validateIdTokenHint`、`IdTokenHintError` | `id-jag/issue-id-jag.ts` | 7（中で ID トークンの署名と claim の検証を呼ぶ） | 呼ぶ関数を生成コードへ移す |
| `resolveRefreshToken`、`validateRefreshTokenUnused`、`validateRefreshTokenClient`、`validateRefreshTokenExpiration`、`validateRefreshTokenSession`、`TokenError` | `id-jag/issue-id-jag.ts` | 76 | 呼ぶ関数を生成コードへ移す |

型は `AccessTokenInfo`、`AccessTokenResolver`、`AuthenticationSessionResolver`、`Jwk`、`JwkSet`、`RefreshTokenInfo`、`RefreshTokenResolver`、`SigningKey`、`TokenClientInfo`、`TokenRequestParams` の 10 個です。

下の 2 行の 8 個は、`id-jag/issue-id-jag.ts` の 3 つの関数だけが呼んでいます。

- `resolveIdJagSubject()`：`validateIdTokenHint()` を呼び、`IdTokenHintError` を `IdJagError` に替える。
- `resolveIdJagSubjectFromRefreshToken()`：refresh_token グラントの 5 つの関数を呼び、`TokenError` を `IdJagError` に替える。
- `resolveIdJagActor()`：`validateIdTokenHint()` を呼び、`IdTokenHintError` を `IdJagError` に替える。

この 3 つは、core の検証を呼んでエラーと戻り値を ID-JAG の形に替えるだけの関数です。
ID トークンの署名の検証と、リフレッシュトークンの再利用の検知を experimental に二重に持つと、片方だけを直した修正が残ります。
そこで、この 3 つは生成元の `features/id-jag/` へ移し、experimental にはリゾルバとして渡します。
`processIdJagIssuanceRequest()` は、すでに `actorTokenResolver` を引数で受け取っているので、同じ形に揃えます。

experimental が生成コードへ投げるエラーは、experimental 自身のクラス（`IdJagError`、`TokenExchangeError`、`DeviceAuthorizationError`、`DeviceVerificationError`）です。
生成コードは、これらを experimental から import して `instanceof` で判定しています。
core のエラーのクラスを experimental と生成コードの間で共有する箇所は、上の 3 つの関数を移すと無くなります。

### google-login が core から使うもの

`packages/google-login/src/nonce.ts` が `generateRandomString` を 1 か所で呼んでいます。
ほかに core の import はありません。

### 生成物に core を写す書き換えを試した結果

コミット済みの 3 つのサンプル（`samples/hono-cloudflare`、`samples/express-flyio`、`samples/nextjs-vercel`）をリポジトリの外に写して試しました。
core のソースを生成物の `core/` に置き、`@maronn-openid-connect/core` の import を相対パスに書き換えました。

- 型検査は、下の `webcrypto` の置き換えを加えると、3 つともエラー 0 件で通りました。
- Express のサンプルは起動し、discovery が 200 を、未登録のクライアントの `/token` が 401 の `invalid_client` を返しました。

このときは experimental のソースも生成物に写しました。
experimental を npm に残す今回の形は、試していません。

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
| `@maronn-openid-connect/core` | npm で公開する | private にする。CLI が生成物の `core/` に写す |
| `@maronn-openid-connect/cli` | npm で公開する。core に依存しない | npm で公開する。テンプレートに core のソースを含む |
| `@maronn-openid-connect/experimental` | npm で公開する。core を peer で参照する | npm で公開する。core に依存しない |
| `@maronn-openid-connect/google-login` | npm で公開する。core を peer で参照する | npm で公開する。core に依存しない |

生成物は次の形になります（Hono、Express、Fastify の場合）。
Next.js は `_oidc-provider/core/` に置きます。

```
oidc-provider/
├── core/                 # packages/core/src の写し。利用者が変えられる
├── endpoints/            # '../core/index.js' のように相対パスで core を import する
├── features/
│   └── id-jag/           # core/ と、npm の @maronn-openid-connect/experimental/id-jag を import する
└── ...
```

core は `core/` の下に置きます。
生成物の直下には、core と同じ名前の `client-auth.ts` と `client-jwks-uri.ts` がすでにあるためです。

## 手順

PR を 4 つに分けます。
どの PR の後も main はビルドとテストが通る状態になります。
PR 2 と PR 3 は、利用者が生成し直す回数を 1 回にするため、同じ Version Packages PR でリリースします。

### 始める前に：台帳の記録を作る

`skills/ledger/SKILL.md` に従い、対応の記録を 1 つ作り、下の PR ごとに実装方針の記録を置きます。
「判断してほしいこと」の 4 つは、利用者の互換性に影響するので `needs-choice` のケースにします。
合意は、人が会話で言ったことだけを `pnpm ledger:agree` で記録します。

### PR 1：core のソースを、写しても型検査が通る形にする

利用者に見える変更はありません。

1. `packages/core/src/crypto-utils.ts` と `packages/core/src/signing-key.ts` から `import type { webcrypto } from 'node:crypto'` を消し、`webcrypto.<型>` をグローバルの型に替える。
2. `packages/core/tsconfig.json` の設定でグローバルの型が見つからないときは、`lib` に足す型を決める。足した型で Web 標準でない API を使えてしまわないかを確かめる。
3. `packages/core/src` のテスト以外のファイルが相対 import だけを持つことを、lint で検査する（`.github/scripts/` に足し、`pnpm run lint` に入れる）。写した core が、生成物の中だけで閉じるようにするためである。

確かめ方：`pnpm --filter @maronn-openid-connect/core test`、`pnpm run typecheck`、`pnpm run lint`。

### PR 2：experimental と google-login から core への依存を外す

core は、この PR の後も npm に残ります。

1. experimental に、内部のモジュールを作る（たとえば `packages/experimental/src/internal/`）。次の 5 個を、内部で呼ぶ補助関数（`resolveJwkSigningAlg()` など）と、core にあるテストごと写す。
   - `generateRandomString`、`sanitizeErrorDescription`、`isPublicTokenClient`、`extractAlgorithmParamsFromJwk`、`importJwkForJwsVerification`
2. `id-jag/redeem-id-jag.ts` の `webcrypto` の型も、PR 1 と同じくグローバルの型に替える。
3. `id-jag/issue-id-jag.ts` の 3 つの関数（`resolveIdJagSubject()`、`resolveIdJagSubjectFromRefreshToken()`、`resolveIdJagActor()`）を、生成元へ移す。
   - 移す先は `apps/hono/src/oidc-provider/features/id-jag/` と、`apps/nextjs/src/app/_oidc-provider/features/id-jag/` の同じ相対パス。テストも移す。
   - `processIdJagIssuanceRequest()` は、サブジェクトの検証に使っていた `refreshTokenResolver` と `authenticationSessionResolver` の代わりに、サブジェクトを返すリゾルバを受け取る。`jwks` をアクターのリゾルバへ渡し続けるかは、実装のときに決める。
   - `features/id-jag/steps/dispatch-id-jag-issuance.ts` が、移した関数をリゾルバとして渡す。
   - `packages/experimental/src/id-jag/index.ts` から、移した関数の export を消す。
4. core の型 10 個を、experimental 自身の型に替える。experimental が読むメンバーだけを持つ型にする。
5. experimental のテストに、core の型の値を experimental の型の引数へ渡せることを確かめる型のテストを足す。core は `devDependencies` に残すので、テストからは import できる。
6. `packages/experimental/package.json` の `peerDependencies` から core を消す。
7. `packages/google-login/src/nonce.ts` の `generateRandomString` を、google-login の中の関数に替える。`packages/google-login/package.json` の `peerDependencies` から core を消す。
8. experimental と google-login のテスト以外のファイルが core を import しないことを、lint で検査する。
9. リリースの決まりを直す。
   - `.github/scripts/verify-release-contract.mjs` の `CORE_DEPENDENT_PACKAGES` と、peer の下限、core の minor と同時のリリースを確かめる検査を消し、テストを直す。
   - `RELEASE.md` の「core のインスタンスを 1 つに保つのは peerDependencies の役割」から「どのパッケージを単独でリリースできるか」までを書き直す。
   - `.changeset/config.json` の `onlyUpdatePeerDependentsWhenOutOfRange` が、peer の参照が無くなった後も要るかを確かめる。
10. `apps/map/changes/` に、移した関数の意図を書く。samples を `pnpm --filter "./samples/*" run generate` で再生成する。
11. changeset を書く。experimental は、ID-JAG の関数の引数と export が変わる破壊的変更である。以前の CLI で `--enable id-jag` を付けて生成した OP は、生成し直すまで experimental の版を固定する、と書く。

確かめ方：`pnpm run lint`、`pnpm run typecheck`、各パッケージのテスト、`pnpm --filter @maronn-openid-connect/cli test:matrix`、`pnpm run test:supply-chain`、`pnpm run test:map-job`、`pnpm run test:e2e`。

### PR 3：CLI が core を生成し、core を private にする

1. `packages/cli/extract.json` の `libraries.core` に、生成物へ写すことと、置き先のディレクトリ（`core`）を書く。
2. `packages/cli/src/extract/collect.ts` で、core のソース（テストと `test-helpers.ts` を除く）を `templates/` に写す。公開する CLI には `packages/core` が無いためである。
3. `packages/cli/src/generate.ts` の `extractProvider()` を変える。
   - 写すファイルに core のファイルを足す。
   - `mapSpecifiers()` の中で `CORE_PACKAGE` を `corePackageName` に替えている箇所（`packages/cli/src/generate.ts:163`）を、出力の `core/index.ts` への相対パスに替える。
   - core のファイルも同じ書き換えに通す。Next.js の配置では、ほかのファイルと同じく拡張子の無い import にする。
   - `corePackageName` のオプション（`packages/cli/src/generator.ts`）を消す。
4. `packages/cli/src/index.ts` の `INSTALL_COMMANDS` と、生成の後に表示される案内から core を消す。`packages/cli/src/registry.ts` のコメントも直す。
5. `maronn-oidc explain` と関数カタログが、core の関数を生成物の `core/` のファイルとして示すかを確かめ、必要なら直す。
6. `packages/cli/scripts/test-matrix.mjs` の `paths` から core を消し、core のパッケージを解決できない状態で生成物の型検査が通ることを確かめる。`packages/cli/src/__tests__/cli.test.ts` に、生成物が `core/` を持ち、`@maronn-openid-connect/core` を import しないことのテストを足す。
7. `packages/core/package.json` に `private: true` を足し、`publishConfig` を消す。`build` と `exports` は残す。apps、`packages/live-op`、experimental のテストが、今のままパッケージ名で import するためである。
8. `.github/scripts/verify-changeset-coverage.mjs` を、`packages/core/src` の変更に cli の changeset を求めるように直す。core の変更が、cli の出荷物の変更になるためである。
9. `.github/scripts/verify-release-contract.mjs` に、core が private であることと、公開するパッケージが core を `dependencies` と `peerDependencies` に持たないことの検査を足す。`RELEASE.md` と `.github/workflows/release.yml` のコメントから、core の公開の説明を消す。
10. samples を直す。
    - `samples/*/package.json` の `dependencies` から core を消し、`build`、`launch`、`test` のスクリプトから core の `--filter` だけを消す。experimental と google-login のビルドは残す。
    - `pnpm --filter "./samples/*" run generate` で再生成する。
    - `samples/hono-cloudflare/scripts/deploy-cloudflare.sh` と `samples/nextjs-vercel/scripts/deploy-vercel.sh` が core をビルドしている箇所と、`samples/nextjs-vercel/README.md` の core の説明を直す。
11. ドキュメントを直す。
    - `README.md`、`AGENTS.md` の「置き場所」、`packages/core/README.md`、`packages/cli/README.md`、`packages/experimental/README.md`、`packages/google-login/README.md`。
    - `docs/library-document/src/content/docs/` の 21 ページ。`guides/core.md` は、生成物の `core/` の説明に書き直す。`introduction.md` と `quick-start.md` のインストールのコマンドから core を消す。
12. cli の changeset を書く。破壊的変更である。以前の CLI で生成した OP は、npm にある core 0.14.1 のままで動き続けること、新しい CLI で生成し直すと `core/` が生成されることを書く。

変えないもの：`apps/hono`、`apps/nextjs`、`packages/live-op`、`apps/map`、`apps/tests`、`packages/map-analysis`、`packages/test-catalog` は、今のまま `packages/core` をパッケージ名かソースの場所で読みます。
`.github/workflows/ci.yml` と `.github/scripts/map-job.mjs` の core のビルドも残します。

確かめ方：PR 2 と同じコマンドに加えて、`pnpm run test:e2e:samples` と、`tests/conformance` の認定計画。

### PR 4：生成コードを更新する手段を足す（判断してほしいことの 4）

1. `.maronn-openid-connect.json` に、生成したファイルごとのハッシュを記録する。
2. `generate` が、利用者が変えていないファイルだけを上書きし、変えたファイルを一覧で示すオプションを足す。
3. `packages/cli/README.md` の「既存ファイルの上書き保護」に、core の修正を取り込む手順を書く。

### リリースの後に人がすること

- npm で `@maronn-openid-connect/core` を非推奨にする（`npm deprecate`）。案内の文には、新しい CLI で生成し直すと core が生成物に入ることを書く。
- npmjs.com の Trusted Publisher の設定から core を外す。

## 既存の利用者への影響

- 以前の CLI で生成した OP は、npm の core 0.14.1 と、その時点の experimental のままで動き続けます。core の新しい版は出ません。
- experimental を新しい版に上げるには、新しい CLI で生成し直す必要があります。`features/id-jag/` の配線が、新しい experimental の引数に合わせて変わるためです。
- 新しい CLI で生成し直すと、`core/` が生成され、`package.json` から core を外せます。
- `npm audit` と Dependabot は、生成物の中の core を検出しません。

## 確かめていないこと

- experimental を npm に残したまま core だけを生成物に写す形の、型検査と起動。試したのは、experimental も写した形です。
- ID-JAG の 3 つの関数を生成元へ移した後の、地図の到達（`pnpm run test:map-job`）。
- Next.js の `next build` が、写した core の import を解決できるか。確かめたのは `tsc` の型検査だけです。
- `samples/fastify-flyio` での型検査。
- 公開する experimental が、private でバージョンを上げない core を `devDependencies` に持つことを、Changesets が受け付けるか。`pnpm changeset status` で確かめます。
- `exactOptionalPropertyTypes` のように、core の `tsconfig.json` より厳しい設定を持つ利用者の `tsconfig.json` での型検査。今の生成コードのステップも同じ条件です。
