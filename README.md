# maronn-openid-connect

OpenID Provider（OP）のコードを、自分のプロジェクトに生成する CLI です。
OP は、OpenID Connect と OAuth 2.1 の認可サーバーです。
生成されるコードは、選んだフレームワークのほかに外部のパッケージを使わず、利用者が読んで書き換えられます。

使い方は[ライブラリのドキュメント](https://maronnjapan.github.io/maronn-openid-connect/)にあります。

## 目的

認証と認可の技術を、動く OP で素早く検証できるようにすることが目的です。
検証の対象は、主に OpenID Provider と OAuth の仕様です。

一定の品質の認証機能をすぐに動かし、その上で仕様を検証する、という使い方を想定しています。
対象は PoC 開発者と、本番導入を見据える開発者です。
学習者への手厚いサポートは主目的としません。

| 観点 | 内容 |
|---|---|
| 依存しない | CLI は実行時の依存パッケージを持たず、生成されるコードが使う外部のパッケージは、選んだフレームワークだけにする |
| 書き換えられる | 仕様に従う処理（core）も含めて、コードを利用者のプロジェクトに生成する。処理はステップごとに 1 ファイルに分ける |
| Speed | 新しい OIDC/OAuth 仕様が出たとき、早期に実装して追随する |
| Fidelity | Conformance テストに通る状態を保ち、仕様どおりに動くことを示す |
| Portability | Web 標準 API だけを使用し、JavaScript が動く環境で動作させる |

## 使い方

CLI で OP のコードを生成します。
対応するフレームワークは、`hono`、`express`、`fastify`、`nextjs` です。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono
```

既定では `./oidc-provider` に、エンドポイント、ログイン画面と同意画面、データの保存先、core が生成されます。
生成された `applyOidc` を自分のアプリで呼び、署名鍵を渡して起動します。

```typescript
import { Hono } from 'hono';
import { applyOidc } from './oidc-provider/hono.js';

const app = new Hono();

applyOidc(app, {
  config: { issuer: 'http://localhost:3000' },
  signingKeyProvider: yourSigningKeyProvider,
});

export default app;
```

既定では無効の機能は、`--enable` で加えます。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono --enable par,dpop
```

クライアントとユーザーの登録、Next.js の手順、データベースへの保存は、ドキュメントの[セットアップ](https://maronnjapan.github.io/maronn-openid-connect/quick-start/)にあります。
生成されたコードに処理を足す方法は、[処理を足す・変える](https://maronnjapan.github.io/maronn-openid-connect/guides/customize/)にあります。

## ライブラリの機能があるディレクトリ

ライブラリとして提供する機能は、次の 2 つのディレクトリにあります。
どちらも npm に公開しています。

### packages/cli

OP のコードを生成する CLI（`@maronn-openid-connect/cli`）です。
利用者が最初に使うのは、このパッケージです。

- `generate` と `setup` で、OP のコードを生成します。`--enable` と `--disable` で機能を選び、`--db` でデータの保存先を選びます。
- `graph` で、生成される OP のエンドポイントとステップを図にします。`explain` で、ステップが呼ぶ関数を core までたどります。
- `--update` で、利用者が変えていないファイルだけを、新しい版のコードに上書きします。

生成するコードの元は、`apps/hono` と `apps/nextjs` にあります。
CLI はビルドのときにそのコードを取り込み、利用者のプロジェクトへ書き出します。
詳しくは [packages/cli/README.md](packages/cli/README.md) を参照してください。

### packages/experimental

新しい仕様を早く試すための、試験的な機能のパッケージ（`@maronn-openid-connect/experimental`）です。
API の互換性は保証しません。

- CLI に `--enable <機能名>` を付けたときだけ、生成されるコードがこのパッケージを使います。
- いまある機能は、Token Exchange（RFC 8693）、Device Authorization Grant（RFC 8628）、Cross-App Access（ID-JAG）、Workload Authorization Grant（draft-02）です。
- 正式な機能に昇格すると、実装は CLI が生成するコードへ移り、このパッケージから削除されます。

詳しくは [packages/experimental/README.md](packages/experimental/README.md) を参照してください。

## ディレクトリの役割

上の 2 つのほかのディレクトリは、ライブラリを作る、確かめる、説明するためのものです。

| ディレクトリ | 役割 |
|---|---|
| `apps/hono`、`apps/nextjs` | CLI が生成するコードの元になる、全機能を有効にした OP。OP の機能は、ここに実装する |
| `apps/hono/src/oidc-provider/core` | 仕様に従う処理（core）。npm には公開せず、CLI が生成するコードの `core/` に写す |
| `packages/google-login` | ログイン画面に「Google でログイン」を加える拡張のパッケージ（`@maronn-openid-connect/google-login`）。npm に公開している |
| `apps/map` | 生成される OP の処理を、エンドポイントから core までブラウザでたどるページ（Provider Map） |
| `apps/tests` | エンドポイントとステップごとに、テストケースを見るページ。Provider Map と一緒に配る |
| `apps/ledger` | 対応の台帳。OP に加えた対応ごとに、何を、なぜ、どう実装したかと、根拠の条文を残す |
| `packages/map-analysis`、`packages/live-op`、`packages/test-catalog`、`packages/test-reach` | Provider Map とテストの画面のデータを作るパッケージ |
| `docs/library-document` | ライブラリのドキュメントのサイト。使い方だけを書く |
| `samples/*` | CLI で生成した OP を、実際のフレームワークとデプロイ先で確かめるサンプル |
| `tests/*` | E2E（`e2e`）、BDD（`features`、`steps`）、OpenID Foundation の Conformance Suite（`conformance`）のテスト |
| `skills/` | AI エージェントに作業を頼むときの手順 |

ディレクトリの中の作りは、[docs/repository-layout.md](docs/repository-layout.md) に書いています。

## 公開しているアプリ

| アプリ | 内容 | 場所 |
|---|---|---|
| ライブラリのドキュメント | 使い方、エンドポイントの説明、機能ごとの設定 | <https://maronnjapan.github.io/maronn-openid-connect/> |
| Provider Map | 生成される OP の処理をたどるページ | <https://maronn-oidc-map.maronn.workers.dev/> |
| テストの画面 | エンドポイントとステップごとの、テストケースとテストのコード | <https://maronn-oidc-map.maronn.workers.dev/tests/> |
| 対応の台帳 | OP の振る舞いを決めた経緯の記録 | <https://maronn-oidc-ledger.maronn.workers.dev/> |

ドキュメントは、AI に読ませるための Markdown でも公開しています。
目次は <https://maronnjapan.github.io/maronn-openid-connect/llms.txt> にあり、各ページは URL の末尾の `/` を `.md` に替えると Markdown で読めます。

## リリース方針

主要フローの7割から8割が動く状態になったら先にリリースし、オプショナルな実装と Conformance 通過はその後に追加します。
「完璧になってから出す」より「動くものを早く出して改善する」ことを優先します。
ただし、テストコードで主要ケースを網羅し、仕様参照を明記することは必須です。

## 開発に参加する

pnpm は Corepack で入れます（`corepack enable`）。
pnpm 10 では、lockfile の overrides と設定が合わず、インストールが失敗します。

```bash
pnpm install
```

```bash
pnpm run build
```

```bash
pnpm run lint
```

- 作業の約束と手順：[AGENTS.md](AGENTS.md)
- リリースの手順：[RELEASE.md](RELEASE.md)
- FAPI 2.0 の設定と機能の一覧：[docs/fapi2-ledger.md](docs/fapi2-ledger.md)
- Conformance Suite の実行：[tests/conformance/README.md](tests/conformance/README.md)
- PR の内容から理解度を確かめる問題を作る手順：[docs/pr-quizzes.md](docs/pr-quizzes.md)

## ライセンス

[MIT](LICENSE)
