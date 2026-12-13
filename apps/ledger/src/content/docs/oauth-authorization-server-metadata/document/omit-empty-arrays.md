---
title: "要素が 0 の配列を載せない"
description: RFC 8414 のパスで返すメタデータから、要素が 0 の配列の項目を除くことを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - RFC 8414 §3.2
focus: [omit]
---

## このページを読む目的

RFC 8414 のパスで返すメタデータに、要素が 0 の配列を載せるかを、条文から辿るためのページです。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装します。
次の点を確かめてください。

- RFC 8414 のエンドポイントでは、要素が 0 の配列の項目を除き、`openid-configuration` の応答は変えないことでよいか。

## いま見ているところ

図の「要素が 0 の配列を除く」の箱です。
[親の実装方針](../)の `omitEmptyArrays()` は、組み立てたメタデータから、値が空の配列の項目を除きます。
ほかの項目を `openid-configuration` と同じにするかは、[openid-configuration と同じ項目と応答で返す](../same-as-discovery/)のケースで扱います。

## したこと

まだ実装していません。
RFC 8414 のエンドポイントは、組み立てたメタデータから、要素が 0 の配列の項目を除いて返します。
いまのメタデータで要素が 0 になりうるのは、設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported` など）です。

## 根拠

実装しているのは、RFC 8414 のエンドポイントが返す文書の、配列の項目の扱いです。
これを決めるには、仕様で、要素のない配列をどう扱うかを確かめる必要がありました。

**なぜこの条文を引くか**：応答の中の配列の扱いを定めるのは、RFC 8414 §3.2 です。

> Claims that return multiple values are represented as JSON arrays.
> Claims with zero elements MUST be omitted from the response.
>
> — RFC 8414 §3.2

**この条文から決まること**：複数の値を持つ項目は JSON の配列で表し、要素が 0 の項目は応答から除かなければなりません。

引いた条文から、RFC 8414 のエンドポイントで除くことは一つに決まり、選ぶ余地は残りません。
`openid-configuration` は OIDC Discovery 1.0 の文書で、この条文は及ばないので、その応答は変えません。

## 確かめ方

実装したら、設定から要素が 0 の配列ができる OP で、RFC 8414 のエンドポイントがその項目を返さないことを確かめるテストを書きます。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、この記録を足した。
