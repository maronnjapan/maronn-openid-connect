---
title: "証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき"
description: 証明書束縛を登録したパブリッククライアントに発行するリフレッシュトークンを、OP が証明書に束縛し、そのリフレッシュトークンが使われるときに証明書を確かめること。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §4
  - RFC 6749 §5.2
  - RFC 9449 §5
focus: [refreshCheck, grantError, bind, refresh]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token the token endpoint issued to a public client registered for certificate-bound access tokens › should be stored with the cnf x5t#S256 of the certificate of the token request'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token the token endpoint issued to a public client registered for certificate-bound access tokens › should be usable with the same certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token the token endpoint issued to a public client registered for certificate-bound access tokens › should be rejected %s as invalid_grant, and stay usable with its certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token bound to a certificate › should refresh with the certificate, and bind the access token and the rotated refresh token to it'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token bound to a certificate › should reject the refresh %s with an uncacheable invalid_grant, and leave the refresh token unused'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts › validateCertificateGrantBinding › a refresh token bound to a certificate › of a client that no longer registers certificate-bound access tokens › should still reject the refresh without the certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should not bind the refresh token of a confidential client to the certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › called by itself › should give a binding that binds the refresh token too for a public client'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a public client registered for certificate-bound access tokens › should store the refresh token it issues with the cnf x5t#S256 of the certificate of the request'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a public client registered for certificate-bound access tokens › should reject a refresh %s as invalid_grant, and leave the refresh token unused'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a confidential client registered for certificate-bound access tokens › should store the refresh token it issues without a cnf'
agreed: { on: 2026-12-12, how: individual, where: chat, timing: before, chose: 案 A }
prs: [305]
---

## このページを読む目的

証明書束縛を登録したパブリッククライアントに発行するリフレッシュトークンを、証明書に束縛すると決めたページです。
RFC 8705 は、この束縛を SHOULD とし、束縛の実装の細部を認可サーバーに任せています。
束縛する案（案 A）と束縛しない案（案 B）を並べ、人と合意して、案 A を実装しました。
読むと、何を束縛し、束縛したリフレッシュトークンが使われるときに何を確かめ、合わないリクエストにどう応答するかが分かります。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 証明書束縛を登録したパブリッククライアントのリフレッシュトークンを、トークンリクエストで提示された証明書に束縛する。
- 束縛したリフレッシュトークンは、同じ証明書を提示したリクエストだけが使える。証明書が無いリクエストと、別の証明書のリクエストは、400 の `invalid_grant` で拒否する。
- コンフィデンシャルクライアントのリフレッシュトークンは束縛しない。

合意の後、実装のなかで決めた点が 3 つあります。
合意の言葉には無かった点なので、これでよいかを判断してください。

1. **証明書が無いリクエストのエラーコードが、もう一つのケースと重なります。**
   [証明書束縛を登録したクライアントが証明書を提示しなかったとき](../certificate-bound-client-without-certificate/) は、証明書の無いトークンリクエストを `invalid_request` で拒否すると合意しています。
   束縛したリフレッシュトークンを証明書なしで提示したリクエストは、この 2 つのケースの両方に当たります。
   このケースの案 A の文言（証明書が無いときも `invalid_grant`）に合わせて、`invalid_grant` を返すようにしました。
   そのために、リフレッシュトークンを確かめるブロックを、証明書の無いリクエストを拒否するブロックより前に置いています。
   `invalid_request` に揃えるほうがよければ、ブロックの順序を入れ替えます。
2. **束縛は、クライアントの登録が変わった後も確かめます。**
   束縛して発行したリフレッシュトークンは、クライアントが証明書束縛の登録をやめた後も、パブリッククライアントでなくなった後も、束縛した証明書を提示したリクエストだけが使えます。
   確かめるかどうかを、いまの登録ではなく、リフレッシュトークンのレコードの `cnf` で決めているためです。
   確かめるのは、`grant_type` が `refresh_token` のリクエストです。
   ID-JAG の発行（実験的な機能）に `subject_token` として渡したリフレッシュトークンは確かめません。「したこと」の最後に書いています。
3. **束縛していない古いリフレッシュトークンは、そのまま使えます。**
   この変更の前に発行したリフレッシュトークンには `cnf` がありません。
   証明書束縛を登録したパブリッククライアントがそれを使うと、ローテーションで発行する次のリフレッシュトークンから、そのリクエストの証明書に束縛します。

## いま見ているところ

図の 4 つの箱です。
「証明書への束縛を作る」と「リフレッシュトークンを発行する」が、束縛する側です。
「証明書に束縛したリフレッシュトークンなら、同じ証明書が提示されたか」と、その先の「400 invalid_grant を返す」が、確かめる側です。

束縛する側では、[方針 2](../) の `bindClientCertificate()` が、パブリッククライアントのときだけ、束縛にリフレッシュトークンを束縛する値（`refreshTokenCnf`）を持たせます。
リフレッシュトークンを発行するステップは変えていません。
束縛が `refreshTokenCnf` を持つときに、保存するレコードへ `cnf` を入れる処理は、DPoP のために作ってあったものです。

確かめる側では、新しいブロック `[validate-certificate-grant-binding]` が、クライアント認証のすぐ後に、提示されたリフレッシュトークンのレコードを読みます。
レコードの `cnf` に `x5t#S256` があれば、リクエストの証明書と比べます。
グラントを検証するステップより前にあるので、拒否したリクエストでは、リフレッシュトークンを使用済みにしません。

コードは、方針 2 のページの「パブリッククライアントのリフレッシュトークンも、同じ証明書に束縛する」と「束縛したリフレッシュトークンは、同じ証明書を提示したリクエストだけが使える」にあります。

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したパブリッククライアント（`token_endpoint_auth_method` が `none`）にリフレッシュトークンを発行するときは、リフレッシュトークンも、トークンリクエストで提示された証明書に束縛します。

- 保存するリフレッシュトークンのレコードに、`cnf` として `{ "x5t#S256": "<値>" }` を残します。
- そのリフレッシュトークンで新しいトークンを求めるリクエストは、同じ証明書を提示したときだけ受け付けます。証明書が無い、または別の証明書のときは、400 の `invalid_grant` で拒否します。拒否したリクエストでは、リフレッシュトークンをローテーションしません。
- 受け付けたリクエストでは、ローテーションで発行する次のリフレッシュトークンも、同じ証明書に束縛します。
- コンフィデンシャルクライアントのリフレッシュトークンは束縛しません。クライアント認証で送り手が限られているためです。

証明書が無いとは、OP がそのリクエストについて証明書の値を受け取れなかったことです。
形の正しくない `Client-Cert` ヘッダーのリクエストも、証明書が無いリクエストとして拒否します。
受け取り方は [クライアント証明書の値を受け取るとき](../../client-certificate/client-certificate-source/) に書いています。

束縛は、認可コードと引き換えに発行するリフレッシュトークンにも、デバイスコードと引き換えに発行するリフレッシュトークンにも付きます。
どちらのグラントも、同じ束縛（`tokenBinding`）を受け取って、同じ関数でレコードに入れるためです。

使用済みのリフレッシュトークン、別のクライアントのリフレッシュトークン、見つからないリフレッシュトークンは、このブロックでは確かめません。
後のグラントの検証が、これまでどおり `invalid_grant` で拒否します。
使用済みのリフレッシュトークンの再提示では、グラントの検証（`[validate-refresh-token-grant]`）がそのグラントのトークンを失効させてから拒否します。
その失効が働くように、ここで先に拒否しないようにしています。

証明書を確かめるのは、`grant_type` が `refresh_token` のリクエストだけです。
実験的な機能の ID-JAG の発行は、リフレッシュトークンを `subject_token` として受け取れますが、そのリクエストでは証明書を確かめません。
ID-JAG の発行は、パブリッククライアントを `unauthorized_client` で拒否します。
そのため、束縛したリフレッシュトークンがこの道を通るのは、発行した後でクライアントの登録がコンフィデンシャルクライアントに変わったときだけです。
そのときは、クライアント認証が送り手を限ります。
DPoP の鍵に束縛したリフレッシュトークンも、ID-JAG の発行では鍵を確かめておらず、同じ扱いです。

## 根拠

実装しているのは、証明書束縛を登録したパブリッククライアントに発行するリフレッシュトークンの束縛と、そのリフレッシュトークンが使われるときの確認です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
パブリッククライアントのリフレッシュトークンをどう扱うとしているかと、束縛に合わないリクエストに使えるエラーコードです。

**なぜこの条文を引くか**：パブリッククライアントに発行するリフレッシュトークンの扱いを、RFC 8705 が述べているのは、§4 です。
束縛が求められているかと、束縛の方法が決まっているかを確かめます。

> When the authorization server issues a
> refresh token to such a client, it SHOULD also bind the refresh token
> to the respective certificate and check the binding when the refresh
> token is presented to get new access tokens.  The implementation
> details of the binding of the refresh token are at the discretion of
> the authorization server.
>
> — RFC 8705 §4

**この条文から決まること**：認可サーバーは、このクライアントに発行するリフレッシュトークンも証明書に束縛し、リフレッシュトークンが提示されたときに束縛を確かめるべきです（SHOULD）。
束縛の実装の細部は、認可サーバーの裁量です。
束縛に合わないリクエストに返すエラーコードは、書かれていません。

**なぜこの条文を引くか**：次に、束縛に合わないリクエストに使えるエラーコードを確かめます。
トークンエンドポイントのエラーレスポンスのコードを定めるのは、RFC 6749 §5.2 です。

> invalid_grant
>       The provided authorization grant (e.g., authorization
>       code, resource owner credentials) or refresh token is
>       invalid, expired, revoked, does not match the redirection
>       URI used in the authorization request, or was issued to
>       another client.
>
> — RFC 6749 §5.2

**この条文から決まること**：`invalid_grant` は、提示されたリフレッシュトークンが無効であることを表すコードです。
束縛した証明書を提示しないリクエストにとって、そのリフレッシュトークンは使えないものなので、このコードが当てはまります。
証明書への束縛に合わないときにこのコードを使うとは、書かれていません。

RFC 8705 §4 は、パブリッククライアントのリフレッシュトークンの束縛を SHOULD とし、束縛の実装の細部を認可サーバーの裁量としています。
束縛するかどうかと、束縛に合わないリクエストのエラーコードに、選ぶ余地があります。

「比べた案」は、このほかに DPoP の条文に触れています。

**なぜこの条文を引くか**：「比べた案」に、案 A は、DPoP がパブリッククライアントのリフレッシュトークンを鍵に束縛する扱いと揃う、と書きました。
その扱いを定めるのは、DPoP のアクセストークンのリクエストを定める RFC 9449 §5 です。

> When an authorization server supporting DPoP issues a refresh token
> to a public client that presents a valid DPoP proof at the token
> endpoint, the refresh token MUST be bound to the respective public
> key.  The binding MUST be validated when the refresh token is later
> presented to get new access tokens.  As a result, such a client MUST
> present a DPoP proof for the same key that was used to obtain the
> refresh token each time that refresh token is used to obtain a new
> access token.  The implementation details of the binding of the
> refresh token are at the discretion of the authorization server.
>
> — RFC 9449 §5

**この条文から決まること**：DPoP では、パブリッククライアントのリフレッシュトークンを鍵に束縛することと、提示されたときに束縛を確かめることが、MUST です。
RFC 8705 §4 は、証明書について同じことを SHOULD としています。
束縛に合わないリクエストに返すエラーコードは、この条文にも書かれていません。
この OP の DPoP の機能は、そのリクエストを `invalid_grant` で拒否していて、案 A はそれに揃えます。

## 比べた案

- **案 A（推奨）**：束縛し、合わないリクエストを `invalid_grant` で拒否する。盗まれたリフレッシュトークンを、別の証明書を持つ攻撃者が使えない。DPoP がパブリッククライアントのリフレッシュトークンを鍵に束縛する扱い（RFC 9449 §5）と、エラーコードも含めて揃う。証明書を取り替えたクライアントは、リフレッシュトークンを使えなくなり、認可をやり直す。
- **案 B**：束縛しない。証明書を取り替えても、リフレッシュトークンを使い続けられる。パブリッククライアントはクライアント認証をしないので、盗まれたリフレッシュトークンで、攻撃者が自分の証明書に束縛したアクセストークンを得られる。

## 確かめ方

- apps/hono の `validate-certificate-grant-binding.test.ts`（先頭の `tests` 欄）で、証明書束縛を登録したパブリッククライアントが認可コードと引き換えに得たリフレッシュトークンのレコードに `cnf` の `x5t#S256` が残ること、同じ証明書で使えること、証明書なしと別の証明書のリクエストを 400 の `invalid_grant` で拒否し、その後も元の証明書で使えることを確かめています。
- 同じファイルで、束縛したリフレッシュトークンを保存しておき、読めない `Client-Cert` ヘッダーのリクエストも拒否すること、拒否したリクエストでリフレッシュトークンを使用済みにしないこと、ローテーションで発行したリフレッシュトークンも束縛すること、クライアントが証明書束縛の登録をやめた後も確かめることを確かめています。
- 同じファイルで、使用済みのリフレッシュトークンと、別のクライアントのリフレッシュトークンを、後のグラントの検証に任せることも確かめています。
- apps/hono の `bind-client-certificate.test.ts` で、コンフィデンシャルクライアントのリフレッシュトークンのレコードに `cnf` が無いことと、ステップの関数がパブリッククライアントにだけ `refreshTokenCnf` を返すことを確かめています。
- apps/nextjs のトークンエンドポイントのテストでも、パブリッククライアントのリフレッシュトークンの束縛と拒否、コンフィデンシャルクライアントのリフレッシュトークンを束縛しないことを確かめています。
- デバイスコードと引き換えに発行するリフレッシュトークンを証明書に束縛することは、証明書のリクエストでは確かめていません。`refreshTokenCnf` を持つ束縛を渡したときにレコードへ `cnf` を入れることは、デバイスコードのステップの既存のテストが確かめています。
- 束縛したリフレッシュトークンを ID-JAG の発行に `subject_token` として渡すリクエストは、テストしていません。証明書を確かめない道であることは、コードを読んで確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、機密クライアントだけを使うので、この振る舞いを検査しません。

## 合意

- 2026-12-12：会話で個別に「案 A」で合意した。証明書束縛を登録したパブリッククライアントのリフレッシュトークンを、証明書に束縛してほしい。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。方針のまとめには無かったケースで、実装を調べるなかで見つけた。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「トークンエンドポイントで、アクセストークンを証明書に束縛する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。提案、引用、比べた案は変えていない。まだ合意しておらず、実装もしていない。
- 2026-12-12 に案 A で合意し、その後で実装した。証明書束縛を登録したパブリッククライアントのリフレッシュトークンを証明書に束縛し、束縛したリフレッシュトークンを確かめるブロック `[validate-certificate-grant-binding]` をトークンエンドポイントに足した。この記録の、読む目的、判断してほしいこと、いま見ているところ、したこと、確かめ方を実装に合わせて書き直し、根拠に、エラーコードを確かめる RFC 6749 §5.2 の条文を足した。RFC 8705 §4 の引用と、比べた案は変えていない。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、「比べた案」が触れていた RFC 9449 §5 の原文を、根拠に引いた。「したこと」の、使用済みのリフレッシュトークンの説明は、仕様の節を名指すのをやめ、失効させるステップを名指すようにした。振る舞いと、比べた案は変えていない。
