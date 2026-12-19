# @maronn-openid-connect/experimental

このディレクトリは試験的に実装したもので、まだ正式にライブラリの機能として提供できていない機能をまとめたものとなります。

## 位置づけ

- core（CLI が生成するコードの `core/`）とは**別 package**です。core の通常動作にこのコードが読み込まれることはありません。
- **API は安定していません。** マイナーリリースでも破壊的に変更されることがあります。本番利用する場合はバージョンを固定してください。
- CLI で `--enable <feature-id>` を明示したときだけ、生成コードがこの package を利用します。デフォルトでは一切参照されません。

## 提供機能

| feature-id | 内容 | 準拠仕様 | import 元 |
|---|---|---|---|
| `token-exchange` | OAuth 2.0 Token Exchange (impersonation) | RFC 8693 | `@maronn-openid-connect/experimental/token-exchange` |
| `device-authorization-grant` | OAuth 2.0 Device Authorization Grant | RFC 8628 | `@maronn-openid-connect/experimental/device-authorization-grant` |
| `id-jag` | Cross-App Access / Identity Assertion Authorization Grant（発行と受領の両側） | draft-ietf-oauth-identity-assertion-authz-grant-04 | `@maronn-openid-connect/experimental/id-jag` |
| `wag-draft-02` | Workload Authorization Grant の認可サーバーの役割（個人ドラフトの第 2 版。版が分かるよう、名前はすべて `wag-draft-02` / `WagDraft02` で始まる） | draft-carleton-workload-authz-grant-02 | `@maronn-openid-connect/experimental/wag-draft-02` |

機能ごとに subpath export で提供します。ルート (`.`) からの再エクスポートは提供しません。機能間でコードを共有しないことで、昇格・削除時に他機能へ影響しない構造を保っています。

```bash
maronn-oidc generate hono --enable token-exchange
pnpm add @maronn-openid-connect/experimental
```

```typescript
import { TOKEN_EXCHANGE_GRANT_TYPE } from '@maronn-openid-connect/experimental/token-exchange';
```

## 移行方法

PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA、RP-Initiated Logout、Back-Channel Logout、Front-Channel Logout、Session Management は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba`、`/rp-initiated-logout` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## core との関係

この package は core に依存しません。`dependencies` にも `peerDependencies` にも core を書いていません。core は npm へ出さず、CLI が生成するコードの `core/` に写します。

experimental の機能が使う core の関数とクラスは、写しを `src/internal/` に持っています。写しは `package.json` の `exports` に載せていないので、import できません。写した元の core のファイルは、写しの各ファイルの先頭に書いてあります。

写しを持つので、experimental を使うアプリには、同じ検証のコードが 2 つ入ります。生成コードの `core/` と、experimental の中の写しです。生成コードの `core/` を変えても、experimental の中の写しは変わりません。たとえば、リフレッシュトークンの検証を変えても、ID-JAG がリフレッシュトークンを `subject_token` として受け取るときの検証は元のままです。

experimental が生成コードへ投げるエラーは、experimental 自身のクラス（`IdJagError`、`TokenExchangeError`、`DeviceAuthorizationError`、`DeviceVerificationError`、`WagDraft02Error`）です。写しの `TokenError` と `IdTokenHintError` は、experimental の中で捕まえて、自身のエラーに替えます。そのため、生成コードの `core/` と experimental の写しのクラスが別でも、生成コードのエラーの判定は変わりません。

ID-JAG の発行に渡したリゾルバ（`refreshTokenResolver`、`authenticationSessionResolver`）が core の `TokenError` を投げたときも、`name` が `'TokenError'` なので、写しの `TokenError` と同じく `invalid_request` に替えます。

> リポジトリ側では、experimental と google-login のファイルが core を import しないこと、`package.json` に core を書かないことを CI で検査しています（`.github/scripts/lint-core-imports.mjs`、`.github/scripts/verify-release-contract.mjs`）。core の関数を直したときは、experimental の写しも直すかを確かめます。詳細は [RELEASE.md](../../RELEASE.md) の「experimental と google-login は core に依存しない」を参照してください。

## 依存方向

```text
生成コード ────> @maronn-openid-connect/experimental（npm から入れる。生成コードの依存として明示）
生成コード ────> core/（packages/cli が apps/hono/src/oidc-provider/core のソースを写す）
packages/experimental ──X──> core（禁止。使う関数は src/internal/ に写す）
core ──X──> packages/experimental（禁止）
```

## 昇格条件

Experimental 機能を正式な機能へ昇格する目安は次のとおりです。

1. 生成 OP の conformance テストが 2 サイクル以上安定していること
2. resolver / store 契約への変更要望が収束していること
3. その仕様がリポジトリのロードマップ（例: FAPI 2.0 対応）で必須になったこと

昇格すると、その機能の実装は CLI が生成するコードの `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）へ移り、この package からは削除されます。

## 利用者ドキュメント

`docs/library-document` の Experimental セクションを参照してください。
