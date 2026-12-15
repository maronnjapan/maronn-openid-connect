---
title: Experimental機能とは
description: 安定性保証のない試験的機能の位置づけと使い方。
---

Experimental 機能は、**新しい OAuth / OIDC 仕様をいち早く試せるようにするための試験実装**です。
`@maronn-openid-connect/core` の安定機能とは別の扱いになります。このページを読んでから個別の機能ページへ進んでください。

## 安定性保証はありません

Experimental 機能には**互換性の保証がありません**。

- 関数名・引数・戻り値・型は、マイナーリリースでも予告なく変更されることがあります
- 設定値の名前や既定値が変わることがあります
- 生成コードの構造（ファイル配置・分割単位）が変わることがあります
- 機能そのものが削除されることがあります（仕様が失効した場合など）

利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定し、アップグレード時は必ず変更履歴（Changeset）を確認してください。

## 本番利用について

Experimental 機能は「自分の要件がこの仕様で実現できるか」を検証するためのものです。
本番環境で使う場合は、少なくとも次を自分の責任で確認してください。

- 生成された in-memory ストアを、永続かつ atomic な実装へ差し替えていること
- アップグレード時に破壊的変更を受け止められる運用になっていること
- 対象仕様の Security Considerations を一次資料で読んでいること

## `@maronn-openid-connect/core` とは別 package です

Experimental 機能は `@maronn-openid-connect/experimental` という**別の package** で提供されます。

```text
packages/cli ────> @maronn-openid-connect/experimental（生成コードの依存）
@maronn-openid-connect/experimental ────> @maronn-openid-connect/core
@maronn-openid-connect/core ──X──> @maronn-openid-connect/experimental（依存しない）
```

core が experimental に依存することはありません。したがって Experimental 機能を有効にしていない OP の挙動は、この package の存在によって一切変わりません。

機能ごとに subpath export で提供されます。ルート（`@maronn-openid-connect/experimental`）からの再エクスポートはありません。

```typescript
import { TOKEN_EXCHANGE_GRANT_TYPE } from '@maronn-openid-connect/experimental/token-exchange';
```

## 明示的に有効化する必要があります

Experimental 機能は**デフォルトで無効**です。CLI の `--enable` で feature-id を明示したときだけ、生成コードに含まれます。

```bash
# Token Exchange を有効にして OP を生成する
maronn-oidc generate hono --enable token-exchange

# 生成コードが必要とする package を追加する
pnpm add hono @maronn-openid-connect/core @maronn-openid-connect/experimental
```

`--enable` を付けずに生成した場合の出力には、Experimental 機能のディレクトリ（`features/<feature-id>/`、Next.js は route group の `(<feature-id>)/` と `_oidc-provider/features/<feature-id>/`）も、標準のエンドポイントに入るその機能のブロックと import も含まれません。同じ CLI のバージョンと同じ指定で再生成しても差分は出ません。

利用可能な feature-id は `maronn-oidc --help` で確認できます。

## 機能一覧

| feature-id | 機能 | 準拠仕様 | ドキュメント |
|---|---|---|---|
| `token-exchange` | OAuth 2.0 Token Exchange | RFC 8693 | [Token Exchange](./token-exchange/) |
| `device-authorization-grant` | Device Authorization Grant | RFC 8628 | [Device Authorization Grant](./device-authorization-grant/) |
| `id-jag` | Cross-App Access / Identity Assertion Authorization Grant | draft-ietf-oauth-identity-assertion-authz-grant-04 | [Cross-App Access / ID-JAG](./id-jag/) |
| `wag-draft-02` | Workload Authorization Grant の認可サーバーの役割 | draft-carleton-workload-authz-grant-02（個人ドラフトの第 2 版） | [Workload Authorization Grant（draft-02）](./wag-draft-02/) |
| `rp-initiated-logout` | RP-Initiated Logout（end_session_endpoint） | RP-Initiated Logout 1.0 (OpenID Foundation Final) | [RP-Initiated Logout](./rp-initiated-logout/) |
| `backchannel-logout` | Back-Channel Logout（ログアウトトークンで RP にログアウトを知らせる。`rp-initiated-logout` が要る） | Back-Channel Logout 1.0 (OpenID Foundation Final) | [Back-Channel Logout](./backchannel-logout/) |
| `frontchannel-logout` | Front-Channel Logout（ログアウトの画面の iframe で RP にログアウトを知らせる。`rp-initiated-logout` が要る） | Front-Channel Logout 1.0 (OpenID Foundation Final) | [Front-Channel Logout](./frontchannel-logout/) |
| `session-management` | Session Management（RP が iframe で OP のセッションの変化を知る。`rp-initiated-logout` が要る） | Session Management 1.0 (OpenID Foundation Final) | [Session Management](./session-management/) |

## 移行方法

PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## 問題の報告

Experimental 機能の不具合・仕様解釈の誤り・API への要望は、GitHub Issue で報告してください。

- <https://github.com/maronnjapan/maronn-openid-connect/issues>

報告時に次を含めてもらえると調査が早くなります。

- 使用した feature-id と `@maronn-openid-connect/experimental` のバージョン
- 生成に使ったコマンド（`--enable` / `--disable` の指定を含む）
- 期待した挙動と実際の挙動（可能なら HTTP のリクエスト / レスポンス）
- 根拠にした一次資料のセクション番号

API への要望は特に歓迎します。Experimental はフィードバックを受けて形を固めるための段階であり、寄せられた要望が安定版（core への昇格）の設計を決めます。
