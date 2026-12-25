---
title: 処理を足す・変える
description: 生成された OP に自分の処理を足す方法と、処理を書き換える・消す方法を、やりたいことから選べるようにまとめます。
---

生成された OP の処理は、利用者が足したり変えたりできます。
方法は、何をしたいかで決まります。

| やりたいこと | 方法 | 生成し直したときの扱い |
|---|---|---|
| ステップの後に、自分の検証や記録を足す | `steps.config.ts` に関数を書く | `steps.config.ts` は上書きされない |
| OP に無いパスを足す | `steps.config.ts` の `routes` に書く | `steps.config.ts` は上書きされない |
| ステップの中の処理を変える | ステップのファイルを書き換える | `--update` は、変えたファイルを残す |
| ステップを消す、順番を変える | フロー文書を編集し、`--flow` で生成する | 同じフロー文書を渡して生成し直す |
| 仕様に従う処理そのものを変える | `core/` のファイルを書き換える | `--update` は、変えたファイルを残す |
| ログイン画面や同意画面を変える | `applyOidc` の `views` オプションで差し替える | 生成されたコードを変えないので、影響を受けない |
| TOTP やパスキーなどのログイン方式を加える、多要素認証にする | `applyOidc` の `loginMethods` と `loginPolicy` オプションに渡す（[ログイン方式と多要素認証](../login-methods/)） | 生成されたコードを変えないので、影響を受けない |
| 機能を加える、外す | `--enable` と `--disable` を付けて生成する（[機能の切り替え](../cli/#feature-toggles)） | 機能ごとのページに手順がある |

どのステップがどのファイルにあるかは、[エンドポイントの一覧](../../endpoints/)の各ページにあります。

## ステップの後に関数を差し込む

生成された `steps.config.ts`（Next.js は `_oidc-provider/steps.config.ts`）には、エンドポイントごとに、ステップの名前が動く順に並んでいます。
名前の右の配列に関数を書くと、その関数はそのステップの直後に動きます。
一度書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きされません。

```ts
import { defineSteps } from './step-values.js';
import { findTenant, denyClosed } from '../policy.js';

export default defineSteps({
  '/token': {
    'parse-request': [],
    'authenticate-client': [({ clientId }) => findTenant(clientId)],
    'require-sender-constraint': [{ run: ({ results }) => denyClosed(results.tenant), canRespond: true }],
    // ...
  },
  routes: [{ path: '/acme/status', methods: ['GET'], run: () => ({ status: 200, body: { ok: true } }) }],
});
```

1. `generate` を実行します。
2. `steps.config.ts` に関数を書きます。
3. 前と同じオプションに `--update` を付けて、`generate` をもう一度実行します。関数の呼び出しが、`pipeline.ts` と画面のファイルに入ります。

書くときに押さえておくことは、次の 4 つです。

- 関数が受け取る値は、書いた位置で決まります。その位置で使える値だけが、エディターの補完に出ます。
- 関数がオブジェクトを返すと、同じリクエストで後に動く関数が `results` として受け取ります。OP のステップが使う値は変わりません。
- 応答を返してリクエストを断れるのは、`{ run, canRespond: true }` の形で書いた関数だけです。
- 応答を返しても、それより前のステップが保存したものは残ります。断る関数は、保存するステップより前に置きます。

次のことは、[CLI の使い方](../cli/#custom-steps-stepsconfigts)に書いています。

- 関数が受け取る値
- 関数が例外を投げたときの扱い
- 画面のエンドポイントでの動き
- CLI がエラーで止まる書き方

## ステップの中の処理を書き換える

ステップが使う値そのものを変えたいときは、ステップのファイルを直接書き換えます。
たとえば ID Token に独自のクレームを足すなら、`endpoints/token/steps/issue-id-token.ts` の `issueIdToken()` を書き換えます。

書き換える前に、生成した直後のコードをコミットしておきます。
CLI を更新したときに、自分の変更と新しい版の変更を見比べられるからです。

## ステップを消す・並べ替える

`maronn-oidc graph --format json` が書き出すフロー文書には、エンドポイントとステップの一覧が入っています。
この文書を編集して `--flow` に渡すと、その内容で OP が生成されます。

```bash
maronn-oidc graph --format json -o op-flow.json
# op-flow.json を編集する（例: /token の steps から issue-id-token を外す）
maronn-oidc generate hono --flow op-flow.json -o ./oidc-provider
```

- 消せるのは、`removable: true` のステップです。エンドポイントごとの消せるステップは、[エンドポイントの一覧](../../endpoints/)の各ページにあります。
- 値のやり取りが無いステップどうしは、順番を変えられます。値を作るステップより前に、その値を読むステップを置くと、エラーになります。
- 画面のエンドポイントのステップの並びは変えられません。

変えられる範囲と、エラーになる変更は、[CLI の使い方](../cli/#フロー文書を編集して生成するflow)に書いています。

## core を変える

クライアントの認証や PKCE の検証のような、仕様に従う処理は、生成されたコードの `core/` にあります。
ステップは core の関数を呼んでいるので、core のファイルを変えると、OP の振る舞いが変わります。
読み方と変えるときの注意は、[core を読む・変える](../core/)にあります。

## 画面を変える

Hono、Express、Fastify では、ログイン画面、同意画面、エラー画面を、`applyOidc` の `views` オプションで差し替えます。

```tsx
applyOidc(app, {
  signingKeyProvider,
  views: {
    loginPage: (params) => <MyLoginPage {...params} />,
  },
});
```

画面は hono/jsx のコンポーネントです。ステータスやヘッダーの変え方は、[CLI の使い方](../cli/#screens-honojsx)に書いています。

## 変えた後に CLI の更新を取り込む

core とステップは生成されたコードの中にあるので、その修正は、新しい CLI で生成し直して取り込みます。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono --update
```

- `--update` を付けると、生成した後に変えていないファイルだけが上書きされます。変えたファイルは残り、最後に一覧で示されます。
- 機能の指定（`--enable`、`--disable`、`--scope`、`--db`、`--fapi2`、`--flow`）は、前に生成したときと同じものを渡します。前の値は `.maronn-openid-connect.json` に記録されています。
- 残ったファイルに新しい版の変更を取り込むときは、`-o` で別のディレクトリに生成して見比べます。

詳しい動きは、[CLI の使い方](../cli/#updating-generated-code)に書いています。

## 変える場所を探す

- [エンドポイントの一覧](../../endpoints/)：エンドポイントごとに、ステップの名前、すること、ファイルが並びます。
- `maronn-oidc explain <エンドポイント>/<ステップ>`：ステップが呼ぶ関数を、core までたどります。
- [理解を助けるツール](../../tools/)：図やブラウザのページで処理をたどる道具の一覧です。
