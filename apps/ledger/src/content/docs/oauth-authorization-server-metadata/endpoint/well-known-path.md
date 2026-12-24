---
title: "オリジンの直下の /.well-known/oauth-authorization-server で受ける"
description: パスを含まない issuer の OP で、RFC 8414 のメタデータを、openid-configuration と同じくオリジンの直下の /.well-known/oauth-authorization-server で返すことを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - RFC 8414 §3
  - RFC 8414 §3.1
focus: [ oauth ]
tests:
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/feature.test.ts › oauth-authorization-server-metadata › routes › should serve GET /.well-known/oauth-authorization-server with the public CORS policy'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should answer 200 with the metadata as JSON cacheable for 3600 seconds'
  - 'apps/hono/src/oidc-provider/app.test.ts › Provider.routes › should list the endpoints of every provider, then those of the enabled features in their order'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should keep a terminating slash of the configured issuer'
  - 'apps/nextjs/src/app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.test.ts › GET /.well-known/oauth-authorization-server › should answer 200 with the metadata as JSON cacheable for 3600 seconds'
prs: [309]
---

## このページを読む目的

RFC 8414 のメタデータを、OP のどのパスで返すかを、条文から辿るためのページです。
パスを含まない issuer（末尾の `/` だけの issuer を含む）の OP で、どのパスに応答するかが分かります。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- パスを含まない issuer（`https://op.example.com`）の OP で、`/.well-known/oauth-authorization-server` で返すことでよいか。

パスを含む issuer（`https://example.com/tenant1`）の OP で、それに合わせたパスでも受けるかは、[パスを含む issuer に合わせたパスでも受けるか](../path-issuer/)のケースで、受けない案 A で合意しました。

## いま見ているところ

図の「`GET /.well-known/oauth-authorization-server` で受ける」の箱が、どのパスのリクエストに応答するかの判断です。
[親の実装方針](../)の「オリジンの直下で受ける」で、機能のルートを `/.well-known/oauth-authorization-server` だけにしました。
このエンドポイントを既定で生成するかは、[既定で生成し、--disable で外せるようにする](../default-generation/)のケースで扱います。
パスを含む issuer の OP でどうするかは、[パスを含む issuer に合わせたパスでも受けるか](../path-issuer/)のケースで扱い、このケースは、パスを含まない issuer の OP だけを扱います。

## したこと

機能のルートを、オリジンの直下の `/.well-known/oauth-authorization-server` にしました。
`openid-configuration` のルートと同じ置き方です。

| issuer | 返すパス |
| --- | --- |
| `https://op.example.com` | `/.well-known/oauth-authorization-server` |
| `https://op.example.com/` | `/.well-known/oauth-authorization-server` |

## 根拠

実装しているのは、メタデータのエンドポイントが、どのパスのリクエストに応答するかです。
これを決めるには、仕様で、メタデータの場所が issuer からどう決まるかと、issuer の末尾に `/` があるときの扱いを確かめる必要がありました。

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

**この条文から決まること**：メタデータの場所は、issuer のホストとパスの間に、`/.well-known/oauth-authorization-server` を入れたパスです。
issuer がパスを含まなければ、オリジンの直下の `/.well-known/oauth-authorization-server` になります。
https を使うことは、issuer が https であること（OP の設定の検査が、ループバックのホスト以外では https を求める）で満たします。

**なぜこの条文を引くか**：issuer のパスの末尾に `/` があるときの扱いを定めるのは、RFC 8414 §3.1 です。

> If the issuer identifier value contains a path component, any
> terminating "/" MUST be removed before inserting "/.well-known/" and
> the well-known URI suffix between the host component and the path
> component.  The client would make the following request when the
> issuer identifier is "https://example.com/issuer1" and the well-known
> URI suffix is "oauth-authorization-server" to obtain the metadata,
> since the issuer identifier contains a path component:
>
> — RFC 8414 §3.1

**この条文から決まること**：issuer の末尾の `/` は、入れる前に除きます。
`https://op.example.com/` のパスは `/` だけなので、除くとパスは残らず、場所は `https://op.example.com` と同じ `/.well-known/oauth-authorization-server` です。

引いた条文を合わせて読むと、パスを含まない issuer の OP では、返すパスは `/.well-known/oauth-authorization-server` に一つに決まり、選ぶ余地は残りません。

## 確かめ方

apps/hono の機能のテストとエンドポイントのテスト、OP のルートの一覧のテスト、Next.js の Route Handler のテスト（先頭の `tests` 欄）で確かめています。
`issuer` の末尾に `/` がある OP でも、同じパスで 200 を返すことを、エンドポイントのテストで確かめています。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、受けるパスを「issuer のパスを後ろに付けた well-known のパス」から「オリジンの直下の /.well-known/oauth-authorization-server」に改め、題、判断してほしいこと、したこと、根拠の結びを書き直した。生成するルートがパスを含む issuer に対応していないと、実装のときに分かったからである。引いた条文は変えていない。
- レビューで、パスを含む issuer に合わせたパスに置かないことは条文からは決まらず、対応の範囲の判断だと指摘された。このケースをパスを含まない issuer の OP に絞り、パスを含む issuer の扱いを、選ぶ余地があるケース（[パスを含む issuer に合わせたパスでも受けるか](../path-issuer/)）に分けた。末尾に `/` がある issuer のテストも足した。
