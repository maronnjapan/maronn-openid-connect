---
title: "mTLS 用のエンドポイントを別のホストに置くとき"
description: クライアント証明書を求めるホストを、ブラウザがつなぐホストと分けるための mtls_endpoint_aliases に、OP がどう対応するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §5
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise the aliases of the settings in mtls_endpoint_aliases'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should leave the alias of the authorization endpoint out of mtls_endpoint_aliases'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryApp › should not advertise mtls_endpoint_aliases when the settings name no alias'
  - 'apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should accept, for an endpoint with an alias, a htu of %s'
  - 'apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should reject a htu of the alias of another endpoint'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion for the alias of an endpoint for clients of mutual TLS › should accept an assertion whose aud is the alias of the endpoint called'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should reject the alias of the endpoint for clients of mutual TLS'
  - 'apps/nextjs/src/app/_oidc-provider/mtls-endpoint-aliases.test.ts › publishedMtlsEndpointAliases › should give the aliases of the endpoints a client calls directly'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/feature.test.ts › mtls › should advertise the aliases of the settings in mtls_endpoint_aliases'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a client assertion for the alias of an endpoint for clients of mutual TLS › should accept an assertion whose aud is the alias of the endpoint called'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（対応する） }
---

## したこと

`mtls_endpoint_aliases` に対応します。OP がすることは、次の二つです。

- 利用者が設定した別名を、ディスカバリのメタデータの `mtls_endpoint_aliases` に出します。設定しなければ出しません。入れるのは、クライアントが直接呼ぶエンドポイントだけで、認可エンドポイントは入れません。
- エンドポイントの URL を前提にした確認で、別名の URL も受け付けます。DPoP proof の `htu` と、クライアントアサーションの `aud` がこれに当たります。受け付けるのは、呼ばれたエンドポイントの別名だけで、別のエンドポイントの別名は受け付けません。`aud` に issuer の文字列だけを受け付ける設定（[クライアントアサーションの aud が issuer の文字列でなかったとき](../../fapi-2-0-foundation/client-assertion-audience-not-issuer/)）の OP は、別名の URL の `aud` も拒否します。

別名は、設定 `mtlsEndpointAliases`（メタデータの名前から別名の URL への対応、既定は空）に書きます。設定は mTLS の機能ではなく OP の設定（`ProviderConfig`）にあり、ディスカバリに出すのは mTLS の機能です。mTLS の機能を持たない OP でも、設定に別名を書けば、二つの確認は別名の URL を受け付けます。ディスカバリには出ません。

TLS の終端、クライアント証明書の要求、別名のホストから OP へのルーティングは、OP の外で行います。OP は、別名のホストに届いたリクエストも、元のホストに届いたリクエストと同じエンドポイントで処理します。

## 根拠

> Authorization servers supporting both clients using mutual TLS and
> conventional clients MAY chose to isolate the server side mutual-TLS
> behavior to only clients intending to do mutual TLS, thus avoiding
> any undesirable effects it might have on conventional clients.
>
> — RFC 8705 §5

> mtls_endpoint_aliases
>    OPTIONAL.  A JSON object containing alternative authorization
>    server endpoints that, when present, an OAuth client intending to
>    do mutual TLS uses in preference to the conventional endpoints.
>
> — RFC 8705 §5

> Metadata parameters within "mtls_endpoint_aliases" that
> do not define endpoints to which an OAuth client makes a direct
> request have no meaning and SHOULD be ignored.
>
> — RFC 8705 §5

RFC 8705 §5 は、mTLS の振る舞いを mTLS のクライアントだけに分けることを MAY とし、そのためのメタデータを OPTIONAL としています。対応するかどうかと、OP がどこまでを受け持つかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：対応する。OP は、設定した別名をディスカバリに出し、URL を前提にした確認で別名も受ける。ブラウザがつなぐホストでは証明書を求めずに済み、利用者に証明書を選ぶ画面が出ない。TLS の終端とホストの振り分けは、利用者が OP の外で構成する。
- **案 B**：対応しない。一つのホストで証明書を任意に求める。OP の変更は要らないが、そのホストにつなぐブラウザにも証明書の要求が届き、証明書を選ぶ画面が出ることがある。
- **案 C**：別名のホストの TLS の終端まで OP が受け持つ。構成は一か所で済むが、OP がフレームワークとデプロイ環境に依存する。

## 実装

別名は OP の設定に置き、ディスカバリに出す関数と、別名の URL を受け付ける関数を、機能に属さない共有のモジュールに置きました。

- `apps/hono/src/oidc-provider/config.ts` に、設定 `mtlsEndpointAliases`（メタデータの名前から別名の URL への対応、既定は空のオブジェクト）を足しました。
- `apps/hono/src/oidc-provider/mtls-endpoint-aliases.ts` の `publishedMtlsEndpointAliases()` が、設定のうち、クライアントが直接呼ぶエンドポイント（`MTLS_ALIAS_ENDPOINT_PATHS` の名前）の別名だけを返します。同じファイルの `mtlsEndpointAliasOf()` が、issuer の下のパス（`/token` など）から、そのエンドポイントの別名の URL を返します。
- `apps/hono/src/oidc-provider/features/mtls/feature.ts` が、`publishedMtlsEndpointAliases()` の返す値が空でなければ、ディスカバリのメタデータの `mtls_endpoint_aliases` に出します。
- `apps/hono/src/oidc-provider/client-auth.ts` の `clientAssertionAudiencesOf()` が、`mtlsEndpointAliasOf()` で、呼ばれたエンドポイントの別名の URL を、クライアントアサーションの `aud` に受け付ける値に加えます。設定 `requireIssuerAsClientAssertionAudience` が `true` のときは加えません。
- `apps/hono/src/oidc-provider/features/dpop/proof.ts` の `endpointUrisOf()` が、`mtlsEndpointAliasOf()` で、呼ばれたエンドポイントの別名の URL を、DPoP proof の `htu` に受け付ける値に加えます。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/mtls-endpoint-aliases.ts`、`apps/nextjs/src/app/_oidc-provider/client-auth.ts`、`apps/nextjs/src/app/_oidc-provider/features/dpop/proof.ts` に持ちます。

## 確かめ方

- apps/hono のテスト（先頭の `tests` 欄）で、設定した別名がディスカバリに出ること、設定しなければ出ないこと、認可エンドポイントの別名を含まないこと、別名の URL を `htu` に持つ DPoP proof と、別名の URL を `aud` に持つクライアントアサーションを受け付けること、別のエンドポイントの別名を拒否すること、issuer だけを受け付ける設定では別名の `aud` を拒否することを確かめています。
- apps/nextjs でも、別名の選び方、ディスカバリ、クライアントアサーションの `aud` を確かめています。DPoP proof の `htu` を別名で確かめるテストは、apps/nextjs にはありません（`features/dpop/proof.ts` は apps/hono と同じ内容です）。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`mtls_endpoint_aliases` があればその URL を使います。認可エンドポイントが入っているとき、別名にだけあるエンドポイントがあるときは失敗にします。別名のトークンエンドポイントが元と違うときは、`fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint` が、元のトークンエンドポイントを証明書なしで呼んで拒否されることを検査します。tests/conformance に足した private_key_jwt + DPoP のプランの OP は別名を設定しないので、このモジュールはスキップされる見込みです。このプランは、まだ実行していません。

## 合意

- 2026-12-10：会話でまとめて「案 A（対応する）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。mtls_endpoint_aliases に対応する。OP は、設定した別名をディスカバリに出し、URL の確認で別名も受ける。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（対応する）」で合意した。mtls_endpoint_aliases は OSS に対応したい、と言った。OP がするのは、設定した別名をディスカバリに出すことと、URL を前提にした確認で別名の URL も受けることの二つ、という案に、「書いていることに同意」と答えた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- `mtls_endpoint_aliases` を実装した。別名の設定は OP の設定に置き、クライアントアサーションの `aud` も別名を受け付けるようにした。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
