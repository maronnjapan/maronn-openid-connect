---
title: コンセプト
description: Maronn OpenID Connect が何で、何のためにあり、どう使うライブラリかを説明します。
---

Maronn OpenID Connect は、OpenID Provider（OP）のコードを、自分のプロジェクトに生成する CLI です。
OP は、OpenID Connect と OAuth 2.1 の認可サーバーです。
生成されるコードは、選んだフレームワークのほかに外部のパッケージを使わず、利用者が読んで書き換えられます。
そのため、一定の品質の認証機能をすぐに動かし、その上で認証と認可の仕様を素早く検証できます。

## 目的

このライブラリの目的は、認証と認可の技術を、動く OP で素早く検証できるようにすることです。
検証の対象は、主に OpenID Provider と OAuth の仕様です。

PoC の開発者が「自分の要件がこの仕様で実現できるか」を確かめる場面を想定しています。
検証が済んだら、本格的な IDaaS や OSS へ移行していく使い方です。
本番への導入を見据える開発者も対象にしています。学習者への手厚いサポートは、主な目的にしていません。

## 2 つの方針

### 外部のパッケージに依存しない

- CLI（`@maronn-openid-connect/cli`）は、実行時に使う依存パッケージを持ちません。
- 生成されるコードが import する外部のパッケージは、選んだフレームワークだけです。Hono、Express、Fastify では `hono`（Express と Fastify は、それぞれのフレームワークも）、Next.js では `next` と `react` です。Express と Fastify でも、ログイン画面と同意画面を `hono/jsx` で描くので、`hono` が要ります。
- 仕様に従う処理（core）は、Fetch API や Web Crypto API などの Web 標準の API だけを使います。core のソースは、npm からインストールするのではなく、生成されるコードの `core/` に含まれます。

OP の処理は外部のパッケージの中に無いので、すべて手元のコードで読めます。
Node.js でも、Cloudflare Workers のようなエッジランタイムでも動きます。

既定では無効の機能のうち、次の 2 つは別のパッケージを使います。

- Experimental 機能は、`@maronn-openid-connect/experimental` を使います。このパッケージも、依存パッケージを持ちません（[Experimental 機能とは](../experimental/)）。
- `google-login` は、`@maronn-openid-connect/google-login` と、Google 公式の `google-auth-library` を使います（[Google ログイン](../guides/google-login/)）。

### コードを書き換えられる

生成されたコードは、core も含めて、利用者のプロジェクトのファイルです。
振る舞いを変えたいときは、そのコードを直接変えます。

- エンドポイントの処理は、リクエストの解析、クライアントの認証、トークンの発行のように、1 段階ずつステップに分かれています。ステップ 1 つが関数 1 つで、ファイルも 1 つです。
- ステップの後に自分の関数を差し込む、ステップの中の処理を書き換える、ステップを消す、という変え方ができます（[処理を足す・変える](../guides/customize/)）。
- CLI が新しくなったときは、`--update` を付けて生成し直します。変えていないファイルだけが上書きされ、変えたファイルは残ります。

各エンドポイントがどのステップに分かれているかは、[エンドポイントの一覧](../endpoints/)にあります。

## 品質を保つ仕組み

生成される OP が仕様どおりに動くことを、次の仕組みで確かめています。

- 各ステップの定義に、根拠になる仕様の節を書いています。生成されるコードでは、ステップのファイルにある `step({...})` の `spec` で確かめられます。[エンドポイントの一覧](../endpoints/)の各ページにも表示されます。
- リポジトリには、生成した OP を OpenID Foundation の Conformance Suite で試験する仕組みがあります。Basic、Implicit、Hybrid、Config、Dynamic、Form Post、FAPI 2.0 と、ログアウトの各プランを実行できます。
- 既定の構成で、PKCE（S256）を必須にし、リフレッシュトークンをローテーションします。

## ほかの選択肢との違い

| | Maronn OpenID Connect | Keycloak | Auth0 |
|---|---|---|---|
| セットアップ | 数分 | 数時間〜 | SaaS の設定が必要 |
| 依存関係 | 選んだフレームワークだけ | 重厚 | クラウドに依存 |
| カスタマイズ | コードを直接変更 | 設定と SPI | 限定的 |
| 目的 | PoC と仕様の検証 | 本番運用 | 本番運用 |

## 対応している仕様

- **OpenID Connect Core 1.0**：Authorization Code Flow、UserInfo、`prompt` / `max_age` / `claims` パラメータ、Request Object（§6.1）
- **OpenID Connect Discovery 1.0**：Provider Metadata、JWKS
- **OAuth 2.1**：PKCE（S256）必須、リフレッシュトークンのローテーションと絶対的な有効期限、Client Credentials Grant、`openid` スコープのない Authorization Code Flow
- **RFC 7662**：Token Introspection
- **RFC 7009**：Token Revocation
- **RFC 9068**：JWT 形式のアクセストークン（`jwt` 形式を選んだとき）

PAR、DPoP、mTLS、CIBA などは、`--enable` で加えます。
実装している機能とパラメータは、[実装している機能](../reference/features/)にまとめています。

## 使い方の流れ

1. `maronn-oidc generate <framework>` で、OP のコードを生成します。
2. 署名鍵とクライアントを登録して、OP を起動します。
3. 生成されたコードを変えながら、要件を検証します。

手順は[セットアップ](../quick-start/)にあります。

## ライブラリの構成

| 構成要素 | 役割 |
|---|---|
| `@maronn-openid-connect/cli` | OP のコードを生成する CLI。Hono、Express、Fastify、Next.js に対応し、`--enable` と `--disable` で機能を選べます（[CLI の使い方](../guides/cli/)） |
| 生成されるコード | エンドポイント、ログイン画面と同意画面、データの保存先（`db/`）、core（`core/`）。利用者のプロジェクトに入ります |
| core | 認可リクエストの検証、トークンの発行、UserInfo、Discovery などの、仕様に従う処理。生成されるコードの `core/` にあります（[core を読む・変える](../guides/core/)） |
| `@maronn-openid-connect/experimental` | 新しい仕様を早く試すための試験的な機能。互換性は保証しません（[Experimental 機能とは](../experimental/)） |
| `@maronn-openid-connect/google-login` | ログイン画面に「Google でログイン」を加える拡張（[Google ログイン](../guides/google-login/)） |

## 理解を助けるツール

生成される OP の処理は、コードを開かなくても、次の道具で確かめられます。

- `maronn-oidc graph`：エンドポイントとステップを図にします。
- `maronn-oidc explain`：ステップが呼ぶ関数を、core までたどります。
- Provider Map：同じ内容を、ブラウザでたどるページです。

それぞれの使いどころは、[理解を助けるツール](../tools/)にあります。
このドキュメントを AI に読ませる方法は、[AI に読ませる](../ai/)にあります。
