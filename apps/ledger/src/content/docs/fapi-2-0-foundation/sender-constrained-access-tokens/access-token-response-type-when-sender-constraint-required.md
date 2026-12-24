---
title: "送信者制約のないトークンを発行しない設定の OP に、認可エンドポイントでアクセストークンを返す response_type が届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、認可エンドポイントからアクセストークンを返す response_type（token を含むもの）の認可リクエストに何をするか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §4.2.2.1
focus: [authorize, discovery, register]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should reject response_type=%s with unsupported_response_type, to be returned to the client'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should accept response_type=%s, which returns no access token'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should accept response_type=code id_token token while the setting is off'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should leave the response types with token out of response_types_supported when only sender-constrained access tokens are issued'
  - 'apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.test.ts › should refuse a registration with a response type that returns an access token when only sender-constrained access tokens are issued'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/authorize/steps/validate-request.test.ts › validateAuthorizationRequestParams › a response_type that returns an access token when only sender-constrained access tokens are issued › should reject response_type=%s with unsupported_response_type, to be returned to the client'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › response_types_supported › should leave the response types with token out when only sender-constrained access tokens are issued'
conformance:
  - fapi2-security-profile-final-ensure-response-type-token-fails
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
prs: [305]
---

## このページを読む目的

前のケース [束縛の無いトークンリクエストが届いたとき](../unbound-request-when-sender-constraint-required/) の設定が、認可エンドポイントから返すアクセストークンまで縛るかを決めたページです。
インプリシットフローとハイブリッドフローの機能を有効にした OP は、認可エンドポイントからアクセストークンを返せます。
そのトークンは束縛できないので、設定がそこまで縛るかを 3 つの案で比べて選んだ経緯を、ここに残しました。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 設定が `true` のとき、認可エンドポイントは、`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）を `unsupported_response_type` で拒否し、ディスカバリにも出さない。
- `code`、`id_token`、`code id_token` は、これまでどおり受け付ける。

次の点は、合意した提案には書いていませんでした。
実装のときに足したので、これでよいかを確かめてください。

- 動的クライアント登録も、`token` を含む `response_types` の登録を、400 の `invalid_client_metadata` で拒否する。

## いま見ているところ

図の「認可リクエストを受け付けるか」、「ディスカバリ」、「クライアントを登録する」です。
[方針 2](../) のコードでは、この 3 つの箱が、OP が答える `response_type` の一覧を `supportedResponseTypes()` から読みます。
このケースは、その関数が設定で一覧から何を落とすかと、落とした `response_type` を 3 つの箱がどう断るかを決めています。
トークンエンドポイントの側（図の「束縛が決まったか」）は、前のケースが決めています。

## したこと

設定 `requireSenderConstrainedAccessTokens`（[送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](../unbound-request-when-sender-constraint-required/)）が `true` のとき、認可エンドポイントは、`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）の認可リクエストを `unsupported_response_type` で拒否します。ディスカバリの `response_types_supported` にも、これらを出しません。

動的クライアント登録（`POST /register`）も、`token` を含む `response_types` の登録を 400 の `invalid_client_metadata` で拒否します。OP が答える `response_type` の一覧は、ディスカバリ、認可リクエストの検証、登録の検証が共有しているので、一覧から落とすと三か所に同じように効きます。提案には登録の拒否を書いていませんでしたが、認可エンドポイントが受け付けない `response_type` を登録できる状態を避けるために、同じ一覧に従わせました。

認可エンドポイントから返すアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛できないためです。`code`、`id_token`、`code id_token` は、認可エンドポイントからアクセストークンを返さないので、これまでどおり受け付けます。

## 根拠

実装しているのは、設定が `true` のときに、認可エンドポイントからアクセストークンを返す `response_type` に答えないことです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
FAPI 2.0 の要求が、認可エンドポイントから返すアクセストークンにも当たるかと、断るときに使えるエラーコードです。

**なぜこの条文を引くか**：まず、設定が満たそうとする要求を、前のケースと同じ条文で確かめます。
この条文が、アクセストークンを発行する場所を区別しているかを見るためです。

> shall only issue sender-constrained access tokens;
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：FAPI 2.0 の認可サーバーは、送信者制約のあるアクセストークンだけを発行します。
条文は、トークンエンドポイントと認可エンドポイントを区別していません。
個別の設定にしたこの要求が、認可エンドポイントから返すアクセストークンまで縛るかどうかは、この条文からは決まりません。

**なぜこの条文を引くか**：次に、断るときのエラーコードを探します。
インプリシットグラントの認可エンドポイントのエラーレスポンスを定める RFC 6749 §4.2.2.1 に、その方法でアクセストークンを得ることに対応していないときのコードがあります。

> unsupported_response_type
>       The authorization server does not support obtaining an
>       access token using this method.
>
> — RFC 6749 §4.2.2.1

**この条文から決まること**：`unsupported_response_type` は、認可サーバーが、その方法でアクセストークンを得ることに対応していないときのコードです。
設定で答えないことにした `response_type` に、このコードを使うかどうかは、この条文は決めていません。

FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めます。
この OP では、インプリシットフローとハイブリッドフローの機能を有効にすると、認可エンドポイントから束縛の無いアクセストークンを返せます。
設定がこれらの機能まで縛るかどうかと、拒否のエラーコードに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：設定が `true` なら、`token` を含む `response_type` を `unsupported_response_type` で拒否し、ディスカバリにも出さない。設定の名前どおり、OP のどこからも束縛の無いアクセストークンが出なくなる。インプリシットフローとハイブリッドフローの機能は、アクセストークンを返さない `response_type` でだけ使える。
- **案 B**：設定はトークンエンドポイントだけを縛り、認可エンドポイントは変えない。実装が小さい。インプリシットフローやハイブリッドフローの機能を有効にしたまま設定を `true` にすると、束縛の無いアクセストークンが出続ける。利用者が、これらの機能を自分で外す必要がある。
- **案 C**：設定が `true` なら、`code` 以外の `response_type` をすべて拒否する。FAPI 2.0 の「`response_type` は `code`」の要求もまとめて満たせる。送信者制約とは別の要求まで一つの設定に入り、個別の設定として使いにくい。

## 確かめ方

- apps/hono の `validate-request.test.ts`、ディスカバリのテスト、動的クライアント登録のテスト（先頭の `tests` 欄）で、`true` のときに、`token` を含む 3 つの `response_type` を `unsupported_response_type` で拒否してクライアントへ返すこと、`code`、`id_token`、`code id_token` を受け付けること、ディスカバリの `response_types_supported` に出さないこと、登録を拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- apps/nextjs の同じステップのテストでも、拒否とディスカバリを確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` のディスカバリの `response_types_supported` が `code`、`id_token`、`code id_token` だけであることを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-response-type-token-fails` で、`response_type=token` の認可リクエストが拒否されることを検査します。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、クライアントの `response_types` が `code` だけだったので、このモジュールは設定が無くても通りました。プランの足し方と、まだ実行していない理由は、[方針 4](../../checks-and-release/) に書きました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「送信者制約も書いてくれた内容でいい」と言った。送信者制約の提案には、認可エンドポイントが token を含む response_type を unsupported_response_type で拒否することが入っている。提案（案 A）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録を、対応とケースの二段だった台帳の形へ移した。提案の中身は変えていない。
- 設定 `requireSenderConstrainedAccessTokens` が `true` のときに、OP が答える `response_type` の一覧から `token` を含むものを落とす形で実装した。一覧を共有する動的クライアント登録も、同じ `response_types` を拒否する。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「送信者制約のないアクセストークンを発行しない」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
