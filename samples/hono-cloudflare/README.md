# Hono + Cloudflare Workers sample

Cloudflare Workers上で動くHono OPで、CLIの `--db sql` で生成したSQLのテーブル（`src/oidc-provider/db/`）に、クライアント・ユーザー・認可トランザクション・コード・トークン・セッション・同意をD1で保存する。ローカルでもWranglerがD1をエミュレートするため、DBソフトやDockerは不要。

`src/oidc-provider/db/` のうち、このサンプルが書いているのはDBインスタンスを返す `instance.ts` だけで、テーブル定義（`schema.sql`）、ストア（`stores.ts`）、クライアントとユーザーの読み書き（`clients.ts`、`users.ts`）はCLIの生成物である。`instance.ts` はCLIが上書きしないので、`pnpm run generate` で再生成しても残る。

`instance.ts` はD1のバインディング（`DB`）を `SqlDatabase` として包み、isolateごとに最初のクエリの前で `schema.sql` のテーブルを作る。文はすべて `CREATE ... IF NOT EXISTS` なので、作成済みのDBでは何も変わらない。そのためマイグレーションは使わない。

クライアントとユーザーもD1のテーブルから読む。Workersはリクエストの処理中にしかD1を使えないので、isolateごとの最初のリクエストで、`src/app.ts` がE2E用のクライアント（`OIDC_CLIENTS_JSON` があればその内容）を `registerClient()` で、開発用のユーザー（testuser / otheruser、パスワードは `password`）を `registerUser()` でテーブルに登録する。client_secret とパスワードはハッシュだけを保存する。`registerClient()` は値が同じなら同じ行を書くので、同時に起動したisolateが登録し合っても行は重複しない。ユーザーはパスワードのハッシュ化にCPU時間がかかるので、登録済みならそのままにする。

`OIDC_CLIENTS_JSON` のクライアントの `keys`（用途ごとの公開鍵）は、`registerClient()` が `client_jwks` テーブルに入れる。OpenID Conformance Suite の署名付き Request Object は、`request_object` の用途の鍵で検証する。

## FAPI 2.0 Security Profile の認可サーバーとして起動する

このサンプルは `--enable par` と `--enable dpop` で生成している。`OIDC_FAPI2_SECURITY_PROFILE=1` で起動すると、`src/app.ts` が FAPI 2.0 Security Profile の認可サーバーの設定を入れる。

- クライアントアサーションの `aud` は issuer の文字列だけを受け付ける（`requireIssuerAsClientAssertionAudience`）
- 送信者制約のあるアクセストークンだけを発行する（`requireSenderConstrainedAccessTokens`）
- 機密クライアントだけを受け付ける（`requireConfidentialClients`）
- PAR を通した認可リクエストだけを受け付ける（`parConfig.requirePushedAuthorizationRequests`）
- 認可コードの有効期間を 60 秒にし、リフレッシュトークンをローテーションしない
- RS256 の鍵の隣に ES256 の署名鍵を作る。`idTokenSignedResponseAlg: 'ES256'` を登録したクライアントの ID Token は、この鍵で署名する

設定しないときは、どれも変わらない。OpenID Conformance Suite の FAPI 2.0 のプランは、この設定で実行する（`tests/conformance/README.md`）。

## ローカル起動（一発）

リポジトリルートから:

```bash
pnpm sample:hono-cloudflare
```

クローン直後でも依存インストール込みで `http://127.0.0.1:3010` に起動する。ローカルDBは `.wrangler/state` に永続化される。別の保存先を使う場合は `OIDC_D1_PERSIST_PATH` を指定する。

## Cloudflare へのデプロイ（一発・ガイド付き）

```bash
pnpm deploy:hono-cloudflare
```

`wrangler login`（未ログイン時のみ）と、アカウント初回デプロイ時のworkers.devサブドメイン登録以外はすべて自動化されている:

- D1データベース（`maronn-openid-connect-sample`）の作成または再利用と `database_id` の自動解決
- デプロイ専用設定 `wrangler.deploy.jsonc`（gitignore済み）の生成。チェックイン済みの `wrangler.jsonc` はローカル開発用にプレースホルダのまま保たれる
- 公開URL（workers.dev）の `ISSUER` への固定（初回のみ2回デプロイ）とDiscoveryでのissuer検証

issuerは `.deploy/issuer` に保存され、2回目以降は1回のデプロイで完了する。カスタムドメインは `--issuer` で指定できる（詳細は `--help`）。

サンプルの署名鍵は起動時生成である。本番相当の検証ではCloudflare Secrets等から固定・ローテーション可能な鍵を読み込むこと。
