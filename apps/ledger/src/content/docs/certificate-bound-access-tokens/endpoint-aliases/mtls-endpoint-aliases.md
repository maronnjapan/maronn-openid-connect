---
title: "mTLS 用のエンドポイントを別のホストに置くとき"
description: クライアント証明書を求めるホストを、ブラウザがつなぐホストと分けるための mtls_endpoint_aliases に、OP がどう対応するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §5
focus: [discovery, clientAuth, dpop]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise the aliases of the settings in mtls_endpoint_aliases'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should leave the alias of the authorization endpoint out of mtls_endpoint_aliases'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should not advertise mtls_endpoint_aliases when the settings name no alias'
  - 'apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should accept, for an endpoint with an alias, a htu of %s'
  - 'apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should reject a htu of the alias of another endpoint'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion for the alias of an endpoint for clients of mutual TLS › should accept an assertion whose aud is the alias of the endpoint called'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should reject the alias of the endpoint for clients of mutual TLS'
  - 'apps/nextjs/src/app/_oidc-provider/mtls-endpoint-aliases.test.ts › publishedMtlsEndpointAliases › should give the aliases of the endpoints a client calls directly'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/feature.test.ts › mtls › should advertise the aliases of the settings in mtls_endpoint_aliases'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a client assertion for the alias of an endpoint for clients of mutual TLS › should accept an assertion whose aud is the alias of the endpoint called'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（対応する） }
prs: [305]
---

## このページを読む目的

mTLS 用のエンドポイントの別名（`mtls_endpoint_aliases`）に、OP が対応するかどうかと、対応するなら OP がどこまでを受け持つかを決めたページです。
別名は、クライアント証明書を求めるホストを、ブラウザがつなぐホストと分けるためのものです。
RFC 8705 は別名への対応を任意としているので、人と合意して決めました。

## 判断してほしいこと

このケースは、実装の前に「案 A（対応する）」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `mtls_endpoint_aliases` に対応する。
- OP は、設定した別名をディスカバリに出す。
- OP は、URL の確認で、別名の URL も受け付ける。

合意の言葉は「URL の確認で別名も受ける」です。
実装は、DPoP proof の `htu` と、クライアントアサーションの `aud` の 2 つを、その確認として扱いました。
この読み方でよいかも確かめてください。

次の点は、合意の節に書いた言葉には無く、実装で決めたことです。
この扱いでよいかも確かめてください。

- 別名の設定を、mTLS の機能ではなく、OP の設定に置く。mTLS の機能を持たない OP でも、設定に別名を書けば、2 つの確認は別名の URL を受け付ける。
- 受け付けるのは、呼ばれたエンドポイントの別名だけにする。
- `aud` に issuer の文字列だけを受け付ける設定の OP は、別名の URL の `aud` も拒否する。

## いま見ているところ

図の 3 つの箱です。
「ディスカバリのメタデータを返す」は、設定した別名を `mtls_endpoint_aliases` に出します。
「クライアントを認証する」と「DPoP のブロックが束縛を決める」は、呼ばれたエンドポイントの別名の URL を、クライアントアサーションの `aud` と、DPoP proof の `htu` に受け付ける値へ加えます。
別名を読む関数と、それを呼ぶ 2 つの確認のコードは、[方針 5](../) に示しました。
このケースは、別名に対応することと、OP がすることを、別名を知らせることと、URL の確認で別名を受け付けることの 2 つに限ることを決めた検討です。

## したこと

`mtls_endpoint_aliases` に対応します。OP がすることは、次の二つです。

- 利用者が設定した別名を、ディスカバリのメタデータの `mtls_endpoint_aliases` に出します。設定しなければ出しません。入れるのは、クライアントが直接呼ぶエンドポイントだけで、認可エンドポイントは入れません。
- エンドポイントの URL を前提にした確認で、別名の URL も受け付けます。DPoP proof の `htu` と、クライアントアサーションの `aud` がこれに当たります。受け付けるのは、呼ばれたエンドポイントの別名だけで、別のエンドポイントの別名は受け付けません。`aud` に issuer の文字列だけを受け付ける設定（[クライアントアサーションの aud が issuer の文字列でなかったとき](../../../fapi-2-0-foundation/client-assertion-audience/client-assertion-audience-not-issuer/)）の OP は、別名の URL の `aud` も拒否します。

別名は、設定 `mtlsEndpointAliases`（メタデータの名前から別名の URL への対応、既定は空）に書きます。設定は mTLS の機能ではなく OP の設定（`ProviderConfig`）にあり、ディスカバリに出すのは mTLS の機能です。mTLS の機能を持たない OP でも、設定に別名を書けば、二つの確認は別名の URL を受け付けます。ディスカバリには出ません。

TLS の終端、クライアント証明書の要求、別名のホストから OP へのルーティングは、OP の外で行います。OP は、別名のホストに届いたリクエストも、元のホストに届いたリクエストと同じエンドポイントで処理します。

## 根拠

実装しているのは、mTLS 用のエンドポイントの別名を、ディスカバリに出し、URL の確認で受け付ける処理です。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
mTLS のクライアントのためにエンドポイントを分けることが求められているか、分けたエンドポイントをどう知らせるか、別名に入れてよいのはどのエンドポイントかです。

**なぜこの条文を引くか**：まず、mTLS を使うクライアントと、使わないクライアントの両方に応える認可サーバーが、振る舞いを分けなければならないかを確かめます。
述べているのは、§5 です。

> Authorization servers supporting both clients using mutual TLS and
> conventional clients MAY chose to isolate the server side mutual-TLS
> behavior to only clients intending to do mutual TLS, thus avoiding
> any undesirable effects it might have on conventional clients.
>
> — RFC 8705 §5

**この条文から決まること**：mTLS の振る舞いを、mTLS を使うクライアントだけに分けることは、認可サーバーが選べます（MAY）。
分けなくても、仕様に反しません。

**なぜこの条文を引くか**：次に、分けたエンドポイントを、クライアントへどう知らせるかを確かめます。
同じ §5 が、そのためのメタデータを定めています。

> mtls_endpoint_aliases
>    OPTIONAL.  A JSON object containing alternative authorization
>    server endpoints that, when present, an OAuth client intending to
>    do mutual TLS uses in preference to the conventional endpoints.
>
> — RFC 8705 §5

**この条文から決まること**：別のエンドポイントは、メタデータ `mtls_endpoint_aliases` の JSON オブジェクトで知らせます。
このメタデータは OPTIONAL です。
あるときは、mTLS を使うクライアントが、元のエンドポイントより優先して使います。

**なぜこの条文を引くか**：最後に、別名に入れてよいエンドポイントを確かめます。
同じ §5 に、入れても意味を持たないものの定めがあります。

> Metadata parameters within "mtls_endpoint_aliases" that
> do not define endpoints to which an OAuth client makes a direct
> request have no meaning and SHOULD be ignored.
>
> — RFC 8705 §5

**この条文から決まること**：クライアントが直接リクエストを送らないエンドポイントを別名に入れても、意味を持たず、無視されるべきです（SHOULD）。
そのため、OP は、クライアントが直接呼ぶエンドポイントの別名だけを出し、認可エンドポイントの別名は出しません。

3 つの条文を合わせて読むと、RFC 8705 §5 は、mTLS の振る舞いを mTLS のクライアントだけに分けることを MAY とし、そのためのメタデータを OPTIONAL としています。
別名の URL へ届いたリクエストの値を、認可サーバーがどう確かめるかは、引いた条文には書かれていません。
対応するかどうかと、OP がどこまでを受け持つかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：対応する。OP は、設定した別名をディスカバリに出し、URL を前提にした確認で別名も受ける。ブラウザがつなぐホストでは証明書を求めずに済み、利用者に証明書を選ぶ画面が出ない。TLS の終端とホストの振り分けは、利用者が OP の外で構成する。
- **案 B**：対応しない。一つのホストで証明書を任意に求める。OP の変更は要らないが、そのホストにつなぐブラウザにも証明書の要求が届き、証明書を選ぶ画面が出ることがある。
- **案 C**：別名のホストの TLS の終端まで OP が受け持つ。構成は一か所で済むが、OP がフレームワークとデプロイ環境に依存する。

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
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「mTLS 用のエンドポイントの別名に対応する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
