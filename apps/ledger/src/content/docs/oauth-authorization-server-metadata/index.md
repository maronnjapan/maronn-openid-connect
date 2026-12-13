---
title: "RFC 8414 の認可サーバーのメタデータを公開する"
description: OP のメタデータを、OIDC Discovery の /.well-known/openid-configuration に加えて、RFC 8414 の /.well-known/oauth-authorization-server でも返せるようにする対応の、全体像と読む順。
status: proposed
started: 2026-12-13
---

## このページを読む目的

この対応で OP の何を変えるのかと、なぜ変えるのかを掴むためのページです。
メタデータを返す流れを図にし、足す部分に印を付けました。
実装のしかたは 3 つの実装方針のページに分けたので、ここでは、どのページが図のどの部分を扱うかを確かめてから、方針 1 へ進んでください。

## 判断してほしいこと

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- 実装方針の 3 つの分け方に、抜けている作業がないか。

選ぶ余地がある 2 つのケース（既定で生成するか、openid-configuration と同じ文書を返すか）は、それぞれのページで判断を求めます。
このページでは、そこまで読まなくて構いません。

## 全体像

いまの OP は、メタデータを OIDC Discovery の `/.well-known/openid-configuration` でだけ返します。
この対応では、同じ組み立ての処理を、RFC 8414 の `/.well-known/oauth-authorization-server` からも呼びます。

```mermaid
flowchart TD
  oidc["/.well-known/openid-configuration<br>（issuer の後ろに付けたパス）で受ける"]
  oauth["/.well-known/oauth-authorization-server<br>（issuer のパスを後ろに付けたパス）で受ける"]:::changed
  collect["公開する署名アルゴリズムを集める<br>collect-signing-algorithms"]
  build["OP のメタデータを組み立てる<br>build-metadata"]
  features["有効な機能の値を足す<br>discoveryOf()"]
  omit["要素が 0 の配列を除く"]:::changed
  respond["キャッシュ可能な JSON で応答する<br>respond"]

  oidc --> collect
  oauth --> collect
  collect --> build
  build --> features
  features --> omit
  omit --> respond
```

上の 2 つの箱が、メタデータを受けるパスです。
左の `openid-configuration` は変えません。
右の `oauth-authorization-server` が、この対応で足すエンドポイントです。
RFC 8414 は、issuer にパスがあるとき、well-known の文字列を、ホストとパスの間に入れたパスで返すことを求めるので、受けるパスは issuer から決まります（方針 1）。

真ん中の 3 つの箱（署名アルゴリズムを集める、組み立てる、機能の値を足す）は、`openid-configuration` のステップをそのまま使い、変えません。
2 つのパスで同じ文書を返すためです（方針 2 のケースで判断を求めます）。

「要素が 0 の配列を除く」は、RFC 8414 が求めるので足す箱です（方針 2）。
最後の「キャッシュ可能な JSON で応答する」は変えません。

## したこと

まだ実装していません。
する予定のことは次のとおりです。

- 機能 `oauth-authorization-server-metadata` を足し、有効なときは、RFC 8414 §3 のパスで、`openid-configuration` と同じメタデータを返す（Hono、Express、Fastify、Next.js）。
- メタデータから、要素が 0 の配列を除く。
- CLI の機能の一覧、地図、ライブラリのドキュメント、サンプルに載せ、リリースの変更（changeset）を書く。

## 背景

MCP の Agent を作るサンプル（WAG の 3 つのアプリ）で、認可サーバーのメタデータを、RFC 8414 の `/.well-known/oauth-authorization-server` で見つけたい、という依頼がありました。
いまの OP は、そのパスに 404 を返すので、クライアントは `openid-configuration` に回るしかありません。

RFC 8414 は、メタデータを公開する認可サーバーに、well-known のパスで JSON の文書を返すことを求めます。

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

WAG の機能も、メタデータを RFC 8414 のものとして扱っています。
WAG draft-02 §8 は、RFC 8414 のメタデータを公開する認可サーバーに、WAG のプロファイルを載せることを求めます。

> An Authorization Server that publishes metadata [RFC8414] SHOULD
> include the value urn:ietf:params:oauth:grant-profile:wag
> (Section 11.2) in its authorization_grant_profiles_supported metadata
> parameter ([IDJAG], Section 7.2).  An Authorization Server that
> includes this value MUST also include urn:ietf:params:oauth:grant-type:jwt-bearer
> in grant_types_supported.
>
> — WAG draft-02 §8

[WAG の対応のメタデータのケース](../wag-draft-02/feature-and-metadata/metadata/)は、この OP が `oauth-authorization-server` を持たないことを書いていました。
この対応で持てるようになるので、そのケースの経緯にも追記します（方針 3）。

## 実装方針

実装は、メタデータを受けるパス、返す文書、利用者への入口の 3 つに分けました。
パスと文書は、図の別の箱を扱い、それぞれに選ぶ余地があるので、別のページで判断できるようにしました。

- [機能として、RFC 8414 のパスでメタデータを受ける](./endpoint/)：図の「`/.well-known/oauth-authorization-server` で受ける」を扱います。どのパスで受けるかと、既定で生成するかを決めます。
- [openid-configuration と同じ文書を返す](./document/)：前のページで受けたリクエストに返す文書を決めます。真ん中の 3 つの箱を使い回すかと、「要素が 0 の配列を除く」を扱います。
- [CLI、地図、ドキュメント、サンプル、リリースに載せる](./cli-docs-release/)：前の 2 つのページのコードを、利用者が生成して使えるようにする作業です。振る舞いは決めません。

しないと決めたことは次のとおりです。

- 署名付きのメタデータ（`signed_metadata`）は返しません。いまの `openid-configuration` も返しておらず、求める利用者もいないからです。
- アプリごとの well-known の名前（`oauth-authorization-server` 以外の名前）は足しません。どのアプリも求めていないからです。
- `openid-configuration` のパス（issuer の後ろに付けるパス）は変えません。OIDC Discovery 1.0 に従うパスで、RFC 8414 に合わせると、いまの RP が見つけられなくなるからです。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- この対応の PR で、この記録を足した。
