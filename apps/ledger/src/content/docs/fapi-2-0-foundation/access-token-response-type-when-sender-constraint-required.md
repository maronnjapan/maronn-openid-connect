---
title: "送信者制約のないトークンを発行しない設定の OP に、認可エンドポイントでアクセストークンを返す response_type が届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、認可エンドポイントからアクセストークンを返す response_type（token を含むもの）の認可リクエストに何をするか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §4.2.2.1
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should reject response_type=%s with unsupported_response_type, to be returned to the client'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should accept response_type=%s, which returns no access token'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should accept response_type=code id_token token while the setting is off'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryApp › should leave the response types with token out of response_types_supported when only sender-constrained access tokens are issued'
  - 'apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.test.ts › should refuse a registration with a response type that returns an access token when only sender-constrained access tokens are issued'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should reject response_type=%s with unsupported_response_type, to be returned to the client'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › response_types_supported › should leave the response types with token out when only sender-constrained access tokens are issued'
conformance:
  - fapi2-security-profile-final-ensure-response-type-token-fails
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
---

## したこと

設定 `requireSenderConstrainedAccessTokens`（[送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](../unbound-request-when-sender-constraint-required/)）が `true` のとき、認可エンドポイントは、`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）の認可リクエストを `unsupported_response_type` で拒否します。ディスカバリの `response_types_supported` にも、これらを出しません。

動的クライアント登録（`POST /register`）も、`token` を含む `response_types` の登録を 400 の `invalid_client_metadata` で拒否します。OP が答える `response_type` の一覧は、ディスカバリ、認可リクエストの検証、登録の検証が共有しているので、一覧から落とすと三か所に同じように効きます。提案には登録の拒否を書いていませんでしたが、認可エンドポイントが受け付けない `response_type` を登録できる状態を避けるために、同じ一覧に従わせました。

認可エンドポイントから返すアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛できないためです。`code`、`id_token`、`code id_token` は、認可エンドポイントからアクセストークンを返さないので、これまでどおり受け付けます。

## 根拠

> shall only issue sender-constrained access tokens;
>
> — FAPI 2.0 Security Profile §5.3.2.1

> unsupported_response_type
>       The authorization server does not support obtaining an
>       access token using this method.
>
> — RFC 6749 §4.2.2.1

FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めます。この OP では、インプリシットフローとハイブリッドフローの機能を有効にすると、認可エンドポイントから束縛の無いアクセストークンを返せます。設定がこれらの機能まで縛るかどうかと、拒否のエラーコードに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：設定が `true` なら、`token` を含む `response_type` を `unsupported_response_type` で拒否し、ディスカバリにも出さない。設定の名前どおり、OP のどこからも束縛の無いアクセストークンが出なくなる。インプリシットフローとハイブリッドフローの機能は、アクセストークンを返さない `response_type` でだけ使える。
- **案 B**：設定はトークンエンドポイントだけを縛り、認可エンドポイントは変えない。実装が小さい。インプリシットフローやハイブリッドフローの機能を有効にしたまま設定を `true` にすると、束縛の無いアクセストークンが出続ける。利用者が、これらの機能を自分で外す必要がある。
- **案 C**：設定が `true` なら、`code` 以外の `response_type` をすべて拒否する。FAPI 2.0 の「`response_type` は `code`」の要求もまとめて満たせる。送信者制約とは別の要求まで一つの設定に入り、個別の設定として使いにくい。

## 実装

OP が答える `response_type` の一覧を返す関数が設定を読み、その一覧を読む三か所が、同じように拒否します。

- `apps/hono/src/oidc-provider/endpoints/authorize/response-type.ts` の `supportedResponseTypes()` が、設定 `requireSenderConstrainedAccessTokens` が `true` のときに、`code` と機能が答える `response_type` の一覧から、`token` を含むものを落とします。
- `apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.ts` の `validateAuthorizationRequestParams()` が、その一覧に無い `response_type` の認可リクエストを、`unsupported_response_type` で拒否します。
- `apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts` の `buildDiscoveryMetadata()` が、その一覧を `response_types_supported` に出します。
- `apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts` の `validateRegistrationMetadata()` が、その一覧に無い `response_types` の登録を、400 の `invalid_client_metadata` で拒否します。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/endpoints/authorize/response-type.ts` に持ちます。

## 確かめ方

- apps/hono の `validate-request.test.ts`、ディスカバリのテスト、動的クライアント登録のテスト（先頭の `tests` 欄）で、`true` のときに、`token` を含む 3 つの `response_type` を `unsupported_response_type` で拒否してクライアントへ返すこと、`code`、`id_token`、`code id_token` を受け付けること、ディスカバリの `response_types_supported` に出さないこと、登録を拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- apps/nextjs の同じステップのテストでも、拒否とディスカバリを確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` のディスカバリの `response_types_supported` が `code`、`id_token`、`code id_token` だけであることを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-response-type-token-fails` で、`response_type=token` の認可リクエストが拒否されることを検査します。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、クライアントの `response_types` が `code` だけだったので、このモジュールは設定が無くても通りました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「送信者制約も書いてくれた内容でいい」と言った。送信者制約の提案には、認可エンドポイントが token を含む response_type を unsupported_response_type で拒否することが入っている。提案（案 A）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
- 設定 `requireSenderConstrainedAccessTokens` が `true` のときに、OP が答える `response_type` の一覧から `token` を含むものを落とす形で実装した。一覧を共有する動的クライアント登録も、同じ `response_types` を拒否する。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
