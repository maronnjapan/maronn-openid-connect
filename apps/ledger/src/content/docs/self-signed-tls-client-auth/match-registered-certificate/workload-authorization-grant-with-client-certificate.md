---
title: "mTLS で認証するクライアントが、クライアント証明書と一緒に WAG を送ったとき"
description: client_id とクライアント証明書を付けた Workload Authorization Grant のトークンリクエストが届いたときに、OP が証明書をクライアントの登録と照らすか。
status: proposed
assessment: needs-choice
specs:
  - RFC 7523 §3.1
  - RFC 8705 §2
  - WAG draft-02 §5
focus: [request, match]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with self_signed_tls_client_auth › should leave a Workload Authorization Grant with a certificate the client did not register to the block of wag-draft-02, which redeems it'
---

## このページを読む目的

mTLS の機能と、実験的な機能 `wag-draft-02` の両方を有効にした OP が、クライアント証明書を付けた Workload Authorization Grant（WAG）のトークンリクエストをどう扱うかを決めるためのページです。
2 つの機能は別々の PR で作られ、組み合わせたときの振る舞いは、どちらの記録も決めていませんでした。
いまの振る舞いと、2 つの案を示すので、どちらにするかを選んでください。

## 判断してほしいこと

- 「比べた案」の案 A と案 B のどちらにするか。案 A は、いまの振る舞いのまま、証明書を登録と照らさずに WAG を引き換えます。案 B は、mTLS で認証するクライアントの `client_id` と証明書のあるリクエストを、クライアントの認証へ進めます。
- 案に無い形がよければ、その形。

合意するまで、いまの振る舞いは変えません。

## いま見ているところ

図の「クライアントを認証するエンドポイントがリクエストを受ける」と、「提示された証明書が、登録した証明書のどれかと同じか」です。
[方針 2](../) の「クライアント認証の前に、証明書を照合するブロックを置く」が足したブロック `[authenticate-mtls-client]` から出てきた検討です。
このブロックは、トークンエンドポイントでは、クライアントの認証 `[authenticate-client]` の直前にあり、`client_id` が名指すクライアントの登録と、提示された証明書を比べます。

WAG の機能は、トークンエンドポイントにブロックを 2 つ置いています。
1 つ目の `[dispatch-wag-draft-02]` は、`[authenticate-mtls-client]` よりも前にあり、クライアントの資格情報を送らないリクエストの WAG に応答します。
このブロックが資格情報と見なすのは、`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion` の 3 つです。
クライアント証明書は、ここに入っていません。
WAG の機能ができたときに、mTLS の機能はまだ無かったからです。
資格情報を送ったリクエストを検証することは、WAG の対応のケース [クライアント認証のない WAG のトークンリクエスト](../../../wag-draft-02/token-endpoint-blocks/request-without-client-authentication/) が決めています。
このページは、そのケースの「資格情報」に、クライアント証明書を含めるかを扱います。

## したこと

まだ決めていません。
いまの実装は、次のように動きます。案 A にあたります。

`client_id` とクライアント証明書を付け、ほかの資格情報を付けない WAG のトークンリクエストには、1 つ目の WAG のブロックが応答します。
`[authenticate-mtls-client]` には届かないので、証明書をクライアントの登録と照らしません。
`client_id` が `self_signed_tls_client_auth` か `tls_client_auth` を登録したクライアントのもので、証明書がその登録と合わなくても、WAG を引き換えます。
発行するアクセストークンは Agent のもので、`client_id` のクライアントは現れません。

`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion` のどれかを一緒に送ったリクエストは、これまでどおりクライアントの認証へ進みます。
そのリクエストでは、`[authenticate-mtls-client]` と `[authenticate-client]` が、証明書とその資格情報を、ほかのグラントと同じ手順で検証します。

## 根拠

実装しているのは、証明書でクライアントを認証する OP が、クライアント認証の要らないグラントのリクエストを、認証へ進めるかどうかです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
リクエストが資格情報を送ったときに何をしなければならないか、クライアント証明書がその資格情報にあたるか、WAG が `client_id` に何を求めるかです。

**なぜこの条文を引くか**：まず、jwt-bearer グラントのリクエストが資格情報を送ったときの扱いを確かめます。
WAG は jwt-bearer グラントで届くので、そのグラントの処理を定める RFC 7523 §3.1 を読みます。

> JWT authorization grants may be used with or without client
> authentication or identification.  Whether or not client
> authentication is needed in conjunction with a JWT authorization
> grant, as well as the supported types of client authentication, are
> policy decisions at the discretion of the authorization server.
> However, if client credentials are present in the request, the
> authorization server MUST validate them.
>
> — RFC 7523 §3.1

**この条文から決まること**：リクエストに資格情報があれば、検証することが MUST です。
どの種類のクライアント認証を受け付けるかは、認可サーバーが決めてよい、とも書いています。
何が「リクエストにある資格情報」にあたるかは、この条文からは決まりません。

**なぜこの条文を引くか**：次に、クライアント証明書が資格情報にあたるかを確かめます。
証明書によるクライアント認証を定める RFC 8705 §2 の最初の文が、証明書の位置づけを書いています。

> This section defines, as an extension of Section 2.3 of OAuth 2.0
> [RFC6749], two distinct methods of using mutual-TLS X.509 client
> certificates as client credentials.
>
> — RFC 8705 §2

**この条文から決まること**：mTLS で認証する方法では、クライアント証明書がクライアントの資格情報です。
ただし、証明書のあるリクエストがいつもこの方法を使っているとは、この文は言っていません。

**なぜこの条文を引くか**：続けて、どのリクエストが mTLS のクライアント認証を使うリクエストなのかを確かめます。
同じ §2 が、そのリクエストに求めることを書いています。

> For all requests to the authorization server utilizing mutual-TLS
> client authentication, the client MUST include the "client_id"
> parameter described in Section 2.2 of OAuth 2.0 [RFC6749].  The
> presence of the "client_id" parameter enables the authorization
> server to easily identify the client independently from the content
> of the certificate.  The authorization server can locate the client
> configuration using the client identifier and check the certificate
> presented in the TLS handshake against the expected credentials for
> that client.  The authorization server MUST enforce the binding
> between client and certificate, as described in either Section 2.1 or
> 2.2 below.  If no certificate is presented, or that which is
> presented doesn't match that which is expected for the given
> "client_id", the authorization server returns a normal OAuth 2.0
> error response per Section 5.2 of [RFC6749] with the "invalid_client"
> error code to indicate failed client authentication.
>
> — RFC 8705 §2

**この条文から決まること**：mTLS のクライアント認証を使うリクエストは、`client_id` を含みます（MUST）。
認可サーバーは、`client_id` でクライアントの登録を探し、証明書をその登録と照らし、合わなければ `invalid_client` を返します。
`client_id` と証明書の両方があるリクエストは、この方法で認証しようとしているリクエストと同じ形です。
その形のリクエストを、いつもこの方法のリクエストとして扱うかは、この条文からは決まりません。

**なぜこの条文を引くか**：最後に、WAG が `client_id` に何を求めるかを確かめます。
WAG のトークンリクエストを定める draft-02 §5 が、クライアント認証と `client_id` の扱いを書いています。

> An Agent
> MAY make the token request without client authentication ([RFC7523],
> Section 3.1), and this specification attaches no meaning to
> client_id.  An Authorization Server MUST NOT require a client
> registration per Agent.
>
> — WAG draft-02 §5

**この条文から決まること**：WAG のリクエストは、クライアント認証なしで送ってよく（MAY）、`client_id` に意味はありません。
認可サーバーは、Agent ごとのクライアントの登録を求めてはなりません（MUST NOT）。
`client_id` を付けた Agent が、TLS の接続にクライアント証明書を使っていることもあり得ます。

引いた条文を合わせて読むと、選ぶ余地が残ります。
`client_id` と証明書のあるリクエストを「資格情報を送ったリクエスト」と読めば、RFC 7523 §3.1 に従って、証明書を登録と照らすことになります。
`client_id` に意味がなく、証明書は TLS の接続のものにすぎないと読めば、資格情報のないリクエストとして、そのまま引き換えることになります。
どちらの読み方でも、WAG のアクセストークンを得るのにクライアント認証は要りません。
`client_id` を付けずに送れば、証明書を照らされずに同じトークンを得られるので、照らすかどうかで、得られるトークンは変わりません。

## 比べた案

- **案 A（推奨）**：いまのまま、クライアント証明書を WAG のリクエストの資格情報と見なさない。`client_id` と証明書だけのリクエストには、証明書を登録と照らさずに応答する。得るもの：WAG のブロックが mTLS の機能を知らずに済み、2 つの機能を別々に足したり外したりできる。TLS の接続に証明書を使う Agent が `client_id` を付けても、拒否されない。失うもの：mTLS で認証するクライアントの `client_id` を名乗り、登録と違う証明書を出したリクエストにも応答する。RFC 7523 §3.1 の「資格情報があれば検証する」を、証明書については当てはめない読み方になる。
- **案 B**：`client_id` が、mTLS の認証方式（`self_signed_tls_client_auth`、`tls_client_auth`）を登録したクライアントのもので、リクエストに証明書があるときは、資格情報を送ったリクエストとして、クライアントの認証へ進める。証明書が登録と合わなければ 401 の `invalid_client` で拒否し、合えば 2 つ目の WAG のブロックが引き換える。得るもの：RFC 7523 §3.1 を、証明書にも当てはめる。失うもの：1 つ目の WAG のブロックが、クライアントの認証より前に、クライアントの登録と証明書の有無を読むことになる。WAG の機能のコードが mTLS の機能を知るので、片方だけを有効にした OP を CLI が生成できるように、作りを変える必要がある。

案 A を推すのは、照らしても照らさなくても、得られるトークンが変わらないからです。
守れるものが増えないのに、2 つの機能のコードが互いを知ることになります。

## 確かめ方

- いまの振る舞いは、apps/hono の `authenticate-mtls-client.test.ts`（先頭の `tests` 欄）で確かめています。`self_signed_tls_client_auth` を登録したクライアントの `client_id` と、そのクライアントが登録していない証明書を付けた WAG のリクエストに、200 と、Agent の `Bearer` のアクセストークンで応答します。
- `tls_client_auth` を登録したクライアントでは、テストしていません。同じブロックを通るので同じ振る舞いになるはずですが、確かめてはいません。
- apps/nextjs では、この組み合わせをテストしていません。
- 案 B に決まったときは、上のテストを、401 の `invalid_client` を確かめるものに書き換え、証明書が登録と合うリクエストのテストを足します。
- OIDF Conformance Suite の検査は、対応づけていません。

## 合意

まだ合意していません。

## 経緯

- 2026-12-12 に、PR #305 へ、実験的な機能 `wag-draft-02`（PR #304）の入った main を取り込んだ。mTLS の機能と WAG の機能を組み合わせたときの振る舞いを、どちらの記録も決めていなかったので、この記録を足した。振る舞いは変えていない。いまの振る舞いを確かめるテストを 1 つ足した。
