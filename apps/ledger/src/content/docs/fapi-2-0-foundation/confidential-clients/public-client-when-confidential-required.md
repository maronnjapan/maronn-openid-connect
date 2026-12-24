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
focus: [discovery, register, authorize, clientAuth]
tests:
  - 'apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.test.ts › should refuse a registration with token_endpoint_auth_method none as invalid_client_metadata when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should leave none out of token_endpoint_auth_methods_supported when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a public client at an endpoint that authenticates clients › should be rejected with invalid_client when only confidential clients are supported'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should reject the request of a client %s with unauthorized_client, to be returned to the client'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should accept the request of a public client while the setting is off'
  - 'apps/hono/src/oidc-provider/confidential-clients.test.ts › isPublicClientRejected › should say a client %s is rejected when only confidential clients are supported'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a public client at an endpoint that authenticates clients › should be rejected with invalid_client when only confidential clients are supported'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a public client when only confidential clients are supported › should reject the request of a client %s with unauthorized_client, to be returned to the client'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › token_endpoint_auth_methods_supported › should leave none out when only confidential clients are supported'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
prs: [305]
---

## このページを読む目的

設定 `requireConfidentialClients` を `true` にした OP が、パブリッククライアントを、どこで、どのエラーで断るかを決めたページです。
FAPI 2.0 は、機密クライアントだけに対応することを求めますが、断り方は決めていません。
設定の形と、登録済みのパブリッククライアントの扱いを 3 つの案で比べて選んだ経緯を、ここに残しました。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 設定の既定は `false` で、設定しない OP は、これまでどおりパブリッククライアントを受け付ける。
- `true` のときは、`none` の登録を 400 の `invalid_client_metadata` で拒否し、ディスカバリに `none` を出さない。
- 登録済みのパブリッククライアントのリクエストは、クライアントを認証するエンドポイントでは `invalid_client` で、認可エンドポイントでは `unauthorized_client` で拒否する。設定を有効にしたときから、そのクライアントは動かなくなる。

次の点は、合意の前のこの記録には書いていませんでした。
実装のときに「したこと」へ足したので、これでよいかを確かめてください。

- 認可エンドポイントでは、登録した認証方式に `none` があるクライアントと、`clientType` が `public` のクライアントを、パブリッククライアントとして扱う。認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので、拒否しない。

## いま見ているところ

図の「ディスカバリ」、「クライアントを登録する」、「認可リクエストを受け付けるか」、「クライアントを認証できたか」の 4 つの箱です。
[方針 3](../) のコードでは、ディスカバリと登録が、`acceptedClientAuthMethods()` で認証方式の一覧から `none` を除きます。
クライアントを認証するエンドポイントは `rejectPublicClient()` で、認可エンドポイントは `isPublicClientRejected()` で、登録済みのパブリッククライアントを断ります。
このケースは、その 4 つの場所が、何を返すかを決めています。

## したこと

設定 `requireConfidentialClients` を足しました。既定は `false` です。パブリッククライアントは、`token_endpoint_auth_method` が `none` のクライアントです。認可エンドポイントでは、登録した認証方式に `none` があるクライアントと、`clientType` が `public` のクライアントを、パブリッククライアントとして扱います。認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので、拒否しません。

- `false`（既定）：これまでと同じです。パブリッククライアントを受け付けます。
- `true`：パブリッククライアントを、次の三か所で受け付けません。
  - 登録：動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `none` の登録を、400 の `invalid_client_metadata` で拒否します。
  - ディスカバリ：`token_endpoint_auth_methods_supported` に `none` を出しません。
  - 登録済みのパブリッククライアント（静的に登録したものと、設定を変える前に登録したもの）のリクエスト：クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）は `invalid_client` で、認可エンドポイントは `unauthorized_client` で拒否します。

## 根拠

実装しているのは、設定が `true` のときに、パブリッククライアントを断ることです。
これを決めるには、仕様で 4 つのことを確かめる必要がありました。
FAPI 2.0 が何を求めるか、何をパブリッククライアントと呼ぶか、クライアントを認証するエンドポイントで断るときのエラーコード、認可エンドポイントで断るときのエラーコードです。

**なぜこの条文を引くか**：まず、設定が満たそうとする要求そのものを確かめます。
FAPI 2.0 Security Profile が認可サーバーに求めることを並べた §5.3.2.1 に、対応するクライアントの種類の項目があります。

> shall only support confidential clients as defined in [@!RFC6749];
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：FAPI 2.0 の認可サーバーが対応するのは、RFC 6749 の言う機密クライアントだけです。
機密でないクライアントをどこで断るかと、どのエラーで断るかは、この条文には書かれていません。

**なぜこの条文を引くか**：上の条文は、機密クライアントの定義を RFC 6749 に委ねています。
断る相手を決めるために、クライアントの種類を定める RFC 6749 §2.1 から、機密でないほうの定義を確かめます。

> public
>    Clients incapable of maintaining the confidentiality of their
>    credentials (e.g., clients executing on the device used by the
>    resource owner, such as an installed native application or a web
>    browser-based application), and incapable of secure client
>    authentication via any other means.
>
> — RFC 6749 §2.1

**この条文から決まること**：パブリッククライアントは、認証情報を秘密に保てず、ほかの手段でも安全に認証できないクライアントです。
この OP は、この定義を、`token_endpoint_auth_method` が `none` のクライアントに当てています。
この当て方は条文には無く、実装の側の読みです。

**なぜこの条文を引くか**：次に、クライアントを認証するエンドポイントで断るときのエラーコードを探します。
トークンエンドポイントのエラーレスポンスを定める RFC 6749 §5.2 に、クライアントの認証に失敗したときのコードがあります。

> invalid_client
>       Client authentication failed (e.g., unknown client, no
>       client authentication included, or unsupported
>       authentication method).
>
> — RFC 6749 §5.2

**この条文から決まること**：`invalid_client` は、クライアントの認証に失敗したときのコードで、例に、対応していない認証方式を挙げています。
受け付けないことにしたパブリッククライアントにこのコードを使うとは、この条文は書いていません。

**なぜこの条文を引くか**：最後に、認可エンドポイントで断るときのエラーコードを探します。
認可エンドポイントのエラーは、§5.2 ではなく、認可コードグラントの認可エンドポイントのエラーレスポンスを定める RFC 6749 §4.1.2.1 にあります。

> unauthorized_client
>       The client is not authorized to request an authorization
>       code using this method.
>
> — RFC 6749 §4.1.2.1

**この条文から決まること**：`unauthorized_client` は、クライアントが、その方法で認可コードを求めることを認められていないときのコードです。
パブリッククライアントを認可エンドポイントでも断るかどうかは、この条文は決めていません。

FAPI 2.0 は機密クライアントだけに対応することを求めますが、パブリッククライアントをどこで、どのエラーで断るかは決めていません。
汎用の OP がこの要求をどう有効にするか、登録済みのパブリッククライアントをどう扱うかに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`。`true` のときは、登録、ディスカバリ、登録済みのクライアントのリクエストの三か所で断る。設定を有効にした時点で、パブリッククライアントが OP を使えなくなる。認可エンドポイントでも断るので、トークンエンドポイントで初めて失敗することがない。登録済みのパブリッククライアントは、設定を有効にしたときから動かなくなる。
- **案 B**：`true` のときも、登録だけを断り、登録済みのパブリッククライアントは動かし続ける。移行の間もクライアントが止まらない。設定を有効にしても、パブリッククライアントが残る。
- **案 C**：設定を作らず、動的クライアント登録の設定（`tokenEndpointAuthMethods`）から `none` を外す運用にする。OP の変更が要らない。静的に登録したパブリッククライアントは防げず、ディスカバリにも `none` が残る。

## 確かめ方

- apps/hono のテスト（先頭の `tests` 欄）で、`true` のときに、`none` の登録を 400 の `invalid_client_metadata` で拒否すること、ディスカバリに `none` を出さないこと、登録済みのパブリッククライアントを、クライアントを認証するエンドポイントで `invalid_client`、認可エンドポイントで `unauthorized_client`（クライアントへ返すエラー）で拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- apps/nextjs の `client-auth.test.ts` と、認可リクエストの検証とディスカバリのステップのテストでも、同じ拒否を確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` のディスカバリの `token_endpoint_auth_methods_supported` に `none` が無いことを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、機密クライアントだけを使うので、パブリッククライアントの拒否を検査しません。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「機密クライアントも書いてくれた内容でよい」と言った。提案（案 A：個別の設定、既定は false、true のときは none の登録を拒否し、ディスカバリから none を外し、登録済みのパブリッククライアントをトークンなどでは invalid_client、認可エンドポイントでは unauthorized_client で拒否する）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録を、対応とケースの二段だった台帳の形へ移した。提案の中身は変えていない。
- 設定 `requireConfidentialClients` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「パブリッククライアントを受け付けない」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
