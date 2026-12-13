---
title: "issuer のパスを後ろに付けた well-known のパスで受ける"
description: RFC 8414 のメタデータを、issuer のホストの直後に /.well-known/oauth-authorization-server を入れ、その後ろに issuer のパスを付けたパスでだけ返すことを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - RFC 8414 §3
  - RFC 8414 §3.1
focus: [oauth]
---

## このページを読む目的

RFC 8414 のメタデータを、OP のどのパスで返すかを、条文から辿るためのページです。
issuer にパスがない OP と、パスがある OP の両方で、どのパスになるかが分かります。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装します。
次の点を確かめてください。

- issuer にパスがあるとき（`https://example.com/tenant1`）は、`/.well-known/oauth-authorization-server/tenant1` でだけ返し、`/.well-known/oauth-authorization-server` と `/tenant1/.well-known/oauth-authorization-server` には返さない（404）ことでよいか。
- 生成する OP が、アプリの最上位（`/`）に組み込まれている前提で、パスを決めてよいか。issuer のパスの分を取り除いてから OP に渡すリバースプロキシの後ろでは、プロキシが `/.well-known/oauth-authorization-server/tenant1` をそのまま OP に渡す必要があります。

## いま見ているところ

図の「`/.well-known/oauth-authorization-server` で受ける」の箱が、どのパスのリクエストに応答するかの判断です。
[親の実装方針](../)の `isAuthorizationServerMetadataPath()` が、リクエストのパスと issuer を比べて、応答するかを決めます。
このエンドポイントを既定で生成するかは、[既定で生成し、--disable で外せるようにする](../default-generation/)のケースで扱います。

## したこと

まだ実装していません。
issuer のパスの末尾の `/` を除き、`/.well-known/oauth-authorization-server` の後ろに付けたパスで、メタデータを返します。
issuer にパスがなければ、`/.well-known/oauth-authorization-server` です。
それ以外のパス（`/.well-known/oauth-authorization-server` の下の、issuer と合わないパス）には 404 を返します。

| issuer | 返すパス |
| --- | --- |
| `https://op.example.com` | `/.well-known/oauth-authorization-server` |
| `https://op.example.com/` | `/.well-known/oauth-authorization-server` |
| `https://example.com/tenant1` | `/.well-known/oauth-authorization-server/tenant1` |
| `https://example.com/tenant1/` | `/.well-known/oauth-authorization-server/tenant1` |

## 根拠

実装しているのは、メタデータのエンドポイントが、どのパスのリクエストに応答するかです。
これを決めるには、仕様で、メタデータの場所が issuer からどう決まるかと、issuer にパスがあるときの扱いを確かめる必要がありました。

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
issuer のパスの後ろに付けるのではなく、前に入れます。
https を使うことは、issuer が https であること（OP の設定の検査が、ループバックのホスト以外では https を求める）で満たします。

**なぜこの条文を引くか**：issuer のパスの末尾に `/` があるときの扱いと、例を示すのは、RFC 8414 §3.1 です。

> If the issuer identifier value contains a path component, any
> terminating "/" MUST be removed before inserting "/.well-known/" and
> the well-known URI suffix between the host component and the path
> component.  The client would make the following request when the
> issuer identifier is "https://example.com/issuer1" and the well-known
> URI suffix is "oauth-authorization-server" to obtain the metadata,
> since the issuer identifier contains a path component:
>
> — RFC 8414 §3.1

**この条文から決まること**：issuer のパスの末尾の `/` は、入れる前に除きます。
`https://example.com/issuer1` なら、パスは `/.well-known/oauth-authorization-server/issuer1` です。

引いた条文を合わせて読むと、返すパスは issuer から一つに決まり、選ぶ余地は残りません。
条文は、ほかのパスで返すことを禁じてはいませんが、クライアントがほかのパスを探すことはないので、ほかのパスには応答しません。

## 確かめ方

実装したら、issuer にパスがない OP とある OP で、返すパスと 404 になるパスを確かめるテストを書きます。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、この記録を足した。
