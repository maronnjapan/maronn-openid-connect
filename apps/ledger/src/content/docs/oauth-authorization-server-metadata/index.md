---
title: "RFC 8414 の認可サーバーのメタデータを公開する"
description: OP のメタデータを、OIDC Discovery の /.well-known/openid-configuration に加えて、RFC 8414 の /.well-known/oauth-authorization-server でも返せるようにする対応の、全体像と読む順。
status: implemented
started: 2026-12-13
prs: [309]
---

## このページを読む目的

この対応で OP の何を変えるのかと、なぜ変えるのかを掴むためのページです。
メタデータを返す流れを図にし、足す部分に印を付けました。
実装は 3 つの実装方針のページに分けて書いたので、ここでは、どのページが図のどの部分を扱うかを確かめてから、方針 1 へ進んでください。

## 判断してほしいこと

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- パスを含む issuer（`https://example.com/tenant1`）の OP で、それに合わせたパス（`/.well-known/oauth-authorization-server/tenant1`）でも受けるかを選んでください。[パスを含む issuer に合わせたパスでも受けるか](./endpoint/path-issuer/)のケースに案を比べました。推すのは、いまの実装のとおり置かない案 A です。実装の前は、受ける計画でした。
- `openid-configuration` の応答からも、機能が加えた要素が 0 の配列の項目を除くように変えたことでよいか（[要素が 0 の配列を載せない](./document/omit-empty-arrays/)）。

選ぶ余地がある 2 つのケース（既定で生成するか、openid-configuration と同じ文書を返すか）は、実装の前に、どちらも推す案で合意しました。

## 全体像

いまの OP は、メタデータを OIDC Discovery の `/.well-known/openid-configuration` でだけ返します。
この対応では、同じ組み立ての処理を、RFC 8414 の `/.well-known/oauth-authorization-server` からも呼びます。

```mermaid
flowchart TD
  oidc["GET /.well-known/openid-configuration<br>で受ける"]
  oauth["GET /.well-known/oauth-authorization-server<br>で受ける（オリジンの直下）"]:::changed
  collect["公開する署名アルゴリズムを集める<br>collect-signing-algorithms"]
  build["OP のメタデータを組み立てる<br>build-metadata"]
  features["有効な機能の値を足す<br>discoveryOf()"]
  omit["要素が 0 の配列の項目を除く<br>build-metadata の中"]:::changed
  respond["キャッシュ可能な JSON で応答する<br>respond"]

  oidc --> collect
  oauth --> collect
  collect --> build
  build --> features
  features --> omit
  omit --> respond
```

上の 2 つの箱が、メタデータを受けるパスです。
左の `openid-configuration` は変えていません。
右の `oauth-authorization-server` が、この対応で足したエンドポイントです。
`openid-configuration` と同じく、オリジンの直下で受けます（方針 1）。

真ん中の 3 つの箱（署名アルゴリズムを集める、組み立てる、機能の値を足す）は、`openid-configuration` のステップをそのまま使い、変えていません。
2 つのパスで同じ文書を返すためです（方針 2）。

「要素が 0 の配列の項目を除く」は、ディスカバリーの `buildDiscoveryMetadata()` の最後に足した処理です（方針 2）。
2 つのパスの文書がどちらも通るので、`openid-configuration` の応答も、機能が加えた空の配列を載せなくなります。
最後の「キャッシュ可能な JSON で応答する」は変えていません。

## したこと

- 既定で有効な機能 `oauth-authorization-server-metadata` を足した。有効なときは、`GET /.well-known/oauth-authorization-server` で、`openid-configuration` と同じステップで組み立てたメタデータを、同じ応答（200、1 時間のキャッシュ、どのオリジンにも読ませる CORS）で返す（Hono、Express、Fastify、Next.js）。
- `openid-configuration` と RFC 8414 の両方のメタデータから、機能が加えた配列も含めて、要素が 0 の配列の項目を除くようにした（[要素が 0 の配列を載せない](./document/omit-empty-arrays/)）。
- 機能のルートが、ディスカバリーと同じ公開の CORS を選べるようにした（`cors: 'public'`）。
- CLI の機能の一覧、地図のシナリオ、ライブラリのドキュメント、サンプルに載せ、リリースの変更（changeset）を書いた。
- [WAG の対応のメタデータのケース](../wag-draft-02/feature-and-metadata/metadata/)に、RFC 8414 のメタデータにも WAG の値が載るようになったことを書き足した。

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

パスを含む issuer に合わせた RFC 8414 のパス（`/.well-known/oauth-authorization-server/<issuer のパス>`）でも受けるかは、まだ決めていません。
いまの実装は置いておらず、[パスを含む issuer に合わせたパスでも受けるか](./endpoint/path-issuer/)のケースで、人の判断を待っています。

## 合意

人の確認はまだです。選ぶ余地がある 2 つのケースは実装の前に合意し、ほかは実装してから人が確認します。
パスを含む issuer のケースは、まだ合意していません。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、受けるパスを、issuer のパスに合わせたパスからオリジンの直下だけに改め、図と「しないこと」を書き直した。生成するルートがパスを含む issuer に対応していないと、実装のときに分かったからである。
- レビューの指摘で 2 つを改めた。要素が 0 の配列を除く処理を `buildDiscoveryMetadata()` に移して `openid-configuration` からも除くようにし、図を書き直した。パスを含む issuer の扱いを、選ぶ余地があるケースに分け、判断してほしいことに足した。
