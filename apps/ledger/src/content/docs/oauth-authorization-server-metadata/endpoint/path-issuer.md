---
title: "パスを含む issuer に合わせたパスでも受けるか"
description: OP の設定の issuer がパスを含むとき（https://example.com/tenant1）に、RFC 8414 のメタデータを /.well-known/oauth-authorization-server/tenant1 でも返すかを決めるケース。
status: proposed
assessment: needs-choice
specs:
  - RFC 8414 §3
  - RFC 8414 §3.1
focus: [ oauth ]
---

## このページを読む目的

OP の設定の `issuer` がパスを含むときに、RFC 8414 のメタデータをどのパスで返すかを決めるページです。
案を比べて、どれにするかを選んでもらうために書きました。

## 判断してほしいこと

- 次の 2 つの案のどちらにするかを選んでください。推すのは案 A です。
  - 案 A：パスを含む issuer に合わせたパス（`/.well-known/oauth-authorization-server/tenant1`）には置かない。いまの実装のままで、パスを含む issuer の OP には、ほかのエンドポイントと同じく対応しない。
  - 案 B：パスを含む issuer に合わせたパスでも受ける。メタデータのエンドポイントだけは、パスを含む issuer の OP でも見つけられるようにする。

このケースは、はじめ[オリジンの直下の /.well-known/oauth-authorization-server で受ける](../well-known-path/)のケースの一部として、仕様どおりと見立てて実装していました。
レビューで、パスを含む issuer に合わせたパスに置かないことは条文からは決まらず、対応の範囲の判断だと指摘されたので、選ぶ余地があるケースとして分けました。

## いま見ているところ

図の「`GET /.well-known/oauth-authorization-server` で受ける」の箱が、パスを含む issuer の OP で、どのパスに応答するかの判断です。
[親の実装方針](../)の「オリジンの直下で受ける」は、機能のルートを `/.well-known/oauth-authorization-server` だけにしています。
パスを含まない issuer の OP でどのパスに応答するかは、[オリジンの直下の /.well-known/oauth-authorization-server で受ける](../well-known-path/)のケースで、仕様どおりに決まっています。
このケースは、それ以外の issuer、つまりパスを含む issuer だけを扱います。

## したこと

まだ合意していません。
いまの実装は案 A のとおりで、パスを含む issuer の OP でも、メタデータを返すのはオリジンの直下の `/.well-known/oauth-authorization-server` だけです。
`issuer` が `https://example.com/tenant1` の OP では、`/.well-known/oauth-authorization-server/tenant1` に 404 を返し、`/.well-known/oauth-authorization-server` に、`issuer` が `https://example.com/tenant1` の文書を返します。

いまの OP は、パスを含む issuer に、ほかのエンドポイントでも対応していません。
OP の設定の検査（`packages/core/src/discovery.ts` の `validateIssuer()`）はパスを含む issuer を受け付けますが、ルートはオリジンの直下に登録されます。
そのため、そのような OP は、メタデータに載せる `https://example.com/tenant1/token` にも、OIDC Discovery の `https://example.com/tenant1/.well-known/openid-configuration` にも 404 を返します。
`authorize` の画面の説明（`apps/hono/src/oidc-provider/endpoints/authorize/page.ts`）も、生成したルートはオリジンの下のパスに組み込む構成に対応していない、と書いています。

## 根拠

実装しているのは、メタデータのエンドポイントが、どのパスのリクエストに応答するかです。
パスを含む issuer の OP で、どのパスに置くことを仕様が求めるかを確かめる必要がありました。

**なぜこの条文を引くか**：メタデータを置く場所を、issuer から作る方法を定めるのは、RFC 8414 §3 です。

> Authorization servers supporting metadata MUST make a JSON document
> containing metadata as specified in Section 2 available at a path
> formed by inserting a well-known URI string into the authorization
> server's issuer identifier between the host component and the path
> component, if any.  By default, the well-known URI string used is
> "/.well-known/oauth-authorization-server".  This path MUST use the
> "https" scheme.  The syntax and semantics of ".well-known" are
> defined in RFC 5785 [RFC5785].  The well-known URI suffix used MUST
> be registered in the IANA "Well-Known URIs" registry
> [IANA.well-known].
>
> — RFC 8414 §3

**この条文から決まること**：メタデータを公開する認可サーバーは、issuer のホストとパスの間に `/.well-known/oauth-authorization-server` を入れたパスで、文書を返さなければなりません。
`issuer` が `https://example.com/tenant1` なら、`https://example.com/.well-known/oauth-authorization-server/tenant1` です。
案 A では、パスを含む issuer の OP は、このパスで文書を返さないので、この条文を満たしません。

**なぜこの条文を引くか**：issuer のパスの末尾に `/` があるときに、どのパスになるかを定めるのは、RFC 8414 §3.1 です。

> If the issuer identifier value contains a path component, any
> terminating "/" MUST be removed before inserting "/.well-known/" and
> the well-known URI suffix between the host component and the path
> component.  The client would make the following request when the
> issuer identifier is "https://example.com/issuer1" and the well-known
> URI suffix is "oauth-authorization-server" to obtain the metadata,
> since the issuer identifier contains a path component:
>
> — RFC 8414 §3.1

**この条文から決まること**：案 B で受けるパスは、issuer のパスの末尾の `/` を除いてから作ります。
`https://example.com/tenant1/` も、`/.well-known/oauth-authorization-server/tenant1` になります。

引いた条文を合わせて読むと、パスを含む issuer の OP がメタデータを公開するなら、置くパスは一つに決まります。
選ぶ余地が残るのは、生成する OP が、パスを含む issuer に対応するかという、対応の範囲です。
いまの OP は、ほかのエンドポイントがパスを含む issuer に対応していないので、メタデータのパスだけを合わせても、その OP は動きません。

## 比べた案

- **案 A（推奨）：パスを含む issuer に合わせたパスには置かない**。得るもの：ルートは `openid-configuration` と同じくオリジンの直下の 1 つだけで、Next.js にもキャッチオールのルートが要りません。パスを含む issuer に対応しないことが、どのエンドポイントでも揃います。失うもの：パスを含む issuer を設定した OP は、RFC 8414 §3 の場所でメタデータを返さず、条文を満たしません。ただし、その OP はトークンエンドポイントなども 404 を返すので、いまも使えない構成です。パスを含む issuer に対応するときは、ほかのエンドポイントと一緒に、別の対応で扱います。
- **案 B：パスを含む issuer に合わせたパスでも受ける**。得るもの：メタデータの場所だけは、パスを含む issuer の OP でも RFC 8414 §3 を満たします。失うもの：issuer のパスを読んで受けるパスを決める処理と、Hono のワイルドカードのルート、Next.js の省略できるキャッチオールのルートが要り、実装の前の計画（`isAuthorizationServerMetadataPath()` のステップ）に戻ります。メタデータを見つけても、そこに載るエンドポイントは 404 を返すので、クライアントはその OP を使えません。

## 確かめ方

案 A のままなら、テストを足しません。
パスを含まない issuer の OP でオリジンの直下に応答することは、[オリジンの直下の /.well-known/oauth-authorization-server で受ける](../well-known-path/)のケースのテストが確かめています。
案 B にするときは、`issuer` を `https://example.com/tenant1` にした OP で、`/.well-known/oauth-authorization-server/tenant1` が 200 を返し、ほかのパスが 404 を返すことを、Hono と Next.js のテストで確かめます。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

まだ合意していません。

## 経緯

- この対応の PR で、この記録を足した。レビューで、パスを含む issuer に合わせたパスに置かないことは対応の範囲の判断で、仕様どおりのケースとして実装したのは見立ての誤りだと指摘されたので、[オリジンの直下の /.well-known/oauth-authorization-server で受ける](../well-known-path/)のケースから分けた。
