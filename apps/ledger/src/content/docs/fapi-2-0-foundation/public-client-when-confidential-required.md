---
title: "機密クライアントだけを受ける設定の OP を、パブリッククライアントが使おうとしたとき"
description: 機密クライアントだけを受ける設定にした OP が、パブリッククライアントの登録と、登録済みのパブリッククライアントのリクエストに何をするか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §2.1
  - RFC 6749 §5.2
  - RFC 6749 §4.1.2.1
tests:
  - 'apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.test.ts › should refuse a registration with token_endpoint_auth_method none as invalid_client_metadata when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryApp › should leave none out of token_endpoint_auth_methods_supported when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a public client at an endpoint that authenticates clients › should be rejected with invalid_client when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should reject the request of a client %s with unauthorized_client, to be returned to the client'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should accept the request of a public client while the setting is off'
  - 'apps/hono/src/oidc-provider/confidential-clients.test.ts › isPublicClientRejected › should say a client %s is rejected when only confidential clients are supported'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a public client at an endpoint that authenticates clients › should be rejected with invalid_client when only confidential clients are supported'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should reject the request of a client %s with unauthorized_client, to be returned to the client'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › token_endpoint_auth_methods_supported › should leave none out when only confidential clients are supported'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
---

## したこと

設定 `requireConfidentialClients` を足しました。既定は `false` です。パブリッククライアントは、`token_endpoint_auth_method` が `none` のクライアントです。認可エンドポイントでは、登録した認証方式に `none` があるクライアントと、`clientType` が `public` のクライアントを、パブリッククライアントとして扱います。認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので、拒否しません。

- `false`（既定）：これまでと同じです。パブリッククライアントを受け付けます。
- `true`：パブリッククライアントを、次の三か所で受け付けません。
  - 登録：動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `none` の登録を、400 の `invalid_client_metadata` で拒否します。
  - ディスカバリ：`token_endpoint_auth_methods_supported` に `none` を出しません。
  - 登録済みのパブリッククライアント（静的に登録したものと、設定を変える前に登録したもの）のリクエスト：クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）は `invalid_client` で、認可エンドポイントは `unauthorized_client` で拒否します。

## 根拠

> shall only support confidential clients as defined in [@!RFC6749];
>
> — FAPI 2.0 Security Profile §5.3.2.1

> public
>    Clients incapable of maintaining the confidentiality of their
>    credentials (e.g., clients executing on the device used by the
>    resource owner, such as an installed native application or a web
>    browser-based application), and incapable of secure client
>    authentication via any other means.
>
> — RFC 6749 §2.1

> invalid_client
>       Client authentication failed (e.g., unknown client, no
>       client authentication included, or unsupported
>       authentication method).
>
> — RFC 6749 §5.2

> unauthorized_client
>       The client is not authorized to request an authorization
>       code using this method.
>
> — RFC 6749 §4.1.2.1

FAPI 2.0 は機密クライアントだけに対応することを求めますが、パブリッククライアントをどこで、どのエラーで断るかは決めていません。汎用の OP がこの要求をどう有効にするか、登録済みのパブリッククライアントをどう扱うかに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`。`true` のときは、登録、ディスカバリ、登録済みのクライアントのリクエストの三か所で断る。設定を有効にした時点で、パブリッククライアントが OP を使えなくなる。認可エンドポイントでも断るので、トークンエンドポイントで初めて失敗することがない。登録済みのパブリッククライアントは、設定を有効にしたときから動かなくなる。
- **案 B**：`true` のときも、登録だけを断り、登録済みのパブリッククライアントは動かし続ける。移行の間もクライアントが止まらない。設定を有効にしても、パブリッククライアントが残る。
- **案 C**：設定を作らず、動的クライアント登録の設定（`tokenEndpointAuthMethods`）から `none` を外す運用にする。OP の変更が要らない。静的に登録したパブリッククライアントは防げず、ディスカバリにも `none` が残る。

## 実装

設定を読む関数を `confidential-clients.ts` にまとめ、登録、ディスカバリ、クライアント認証、認可エンドポイントが、それぞれ呼びます。

- `apps/hono/src/oidc-provider/config.ts` に、設定 `requireConfidentialClients`（既定は `false`）を足しました。
- `apps/hono/src/oidc-provider/confidential-clients.ts` の `acceptedClientAuthMethods()` が、設定が `true` のときに、認証方式の一覧から `none` を除きます。同じファイルの `isPublicClientRejected()` が、設定が `true` で、クライアントの `clientType` が `public` か、登録した認証方式に `none` があるときに、`true` を返します。
- 登録：`apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts` の `validateRegistrationMetadata()` が、`acceptedClientAuthMethods()` の返す一覧だけを `token_endpoint_auth_method` に受け付けます。
- ディスカバリ：`apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts` の `buildDiscoveryMetadata()` が、`acceptedClientAuthMethods()` の返す一覧を `token_endpoint_auth_methods_supported` に出します。
- クライアントを認証するエンドポイント：`apps/hono/src/oidc-provider/client-auth.ts` の `verifyPresentedClientCredential()` が `rejectPublicClient()` を呼び、設定が `true` で、使われた認証方式が `none` のリクエストに、`invalid_client` を投げます。6 つのエンドポイントのクライアント認証のステップは、どれもこの関数を通ります。
- 認可エンドポイント：`apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.ts` の `validateAuthorizationRequestParams()` が、`redirect_uri` を確かめた後に `isPublicClientRejected()` を呼び、`unauthorized_client` をクライアントへリダイレクトで返します。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/confidential-clients.ts` と `apps/nextjs/src/app/_oidc-provider/client-auth.ts` に持ちます。

## 確かめ方

- apps/hono のテスト（先頭の `tests` 欄）で、`true` のときに、`none` の登録を 400 の `invalid_client_metadata` で拒否すること、ディスカバリに `none` を出さないこと、登録済みのパブリッククライアントを、クライアントを認証するエンドポイントで `invalid_client`、認可エンドポイントで `unauthorized_client`（クライアントへ返すエラー）で拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- apps/nextjs の `client-auth.test.ts` と、認可リクエストの検証とディスカバリのステップのテストでも、同じ拒否を確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` のディスカバリの `token_endpoint_auth_methods_supported` に `none` が無いことを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、機密クライアントだけを使うので、パブリッククライアントの拒否を検査しません。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「機密クライアントも書いてくれた内容でよい」と言った。提案（案 A：個別の設定、既定は false、true のときは none の登録を拒否し、ディスカバリから none を外し、登録済みのパブリッククライアントをトークンなどでは invalid_client、認可エンドポイントでは unauthorized_client で拒否する）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
- 設定 `requireConfidentialClients` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
