---
title: "Workload Authorization Grant（draft-02）を実験的な機能として受け付ける"
description: プラットフォームの Workload Identity Provider が署名した Workload Authorization Grant を、jwt-bearer グラントで受け付けてアクセストークンを発行する実験的な機能を足した対応の、全体像と読む順。
status: implemented
started: 2026-12-10
prs: [304]
---

## このページを読む目的

この対応が OP の何を変えたのかと、なぜ変えたのかを掴むためのページです。
トークンエンドポイントが WAG を引き換える流れを図にし、足した部分に印を付けました。
実装のしかたは 7 つの実装方針のページに分けたので、ここでは、どのページが図のどの部分を扱うかを確かめてください。

## 判断してほしいこと

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- 実装方針の 7 つの分け方に、抜けている作業がないか。

コードとケースの判断は、それぞれのページで求めます。
このページでは、そこまで読まなくて構いません。

## 全体像

この対応には、4 つの用語が出てきます。
**Agent** は、プラットフォームの上で動くソフトウェアのワークロードで、利用者の環境に作られては消えます。
**Workload Identity Provider**（WIdP）は、プラットフォームが持つ発行者で、Agent を一つ名指しした JWT に署名します。
**Workload Authorization Grant**（WAG）は、その JWT です。JOSE ヘッダーの `typ` は `oauth-wag+jwt` で、Agent はこれを jwt-bearer グラント（`grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`）の `assertion` に入れて、トークンエンドポイントへ送ります。
**登録**は、OP の管理者が、信頼する Workload Identity Provider ごとに設定に書くもので、発行者、鍵、何を許可するかの方針（`permissions`）を持ちます。

トークンエンドポイントは、WAG のトークンリクエストを次の順に処理します。

```mermaid
flowchart TD
  parse["トークンリクエストを解析する<br>parse-request"]
  dispatch["WAG のブロック（クライアント認証の前）<br>資格情報のない jwt-bearer のリクエストに応答する"]:::changed
  authenticate["クライアントを認証する<br>authenticate-client"]
  dispatchAuth["WAG のブロック（クライアント認証の後）<br>認証を通った jwt-bearer のリクエストに応答する"]:::changed
  route{"アサーションの typ が<br>oauth-wag+jwt か"}:::changed
  others["後ろのブロックへ渡す<br>jwt-bearer を受けるほかの機能（id-jag）"]
  match["Workload Identity Provider の登録を照合する"]:::changed
  signature["一致した登録の鍵で署名を検証する"]:::changed
  claims["クレームを検証する<br>必須のクレーム、aud、時刻"]:::changed
  permissions["登録の方針で、リソースとスコープを決める"]:::changed
  issue["Agent のアクセストークンを発行する<br>リフレッシュトークンは発行しない"]:::changed
  error["400 のエラーを返す<br>誰が対処すべきかを書く"]:::changed
  discovery["メタデータを返す<br>/.well-known/openid-configuration"]
  metadata["WAG のプロファイルと jwt-bearer を載せる"]:::changed

  parse --> dispatch
  dispatch -- 資格情報を送らない --> route
  dispatch -- 資格情報を送った --> authenticate
  authenticate -- 認証を通った --> dispatchAuth
  dispatchAuth --> route
  route -- ほかの typ --> others
  route -- oauth-wag+jwt --> match
  match --> signature
  signature --> claims
  claims --> permissions
  permissions --> issue
  route -. ほかの機能がない .-> error
  match -. 一致しない .-> error
  signature -. 検証できない .-> error
  claims -. 正しくない .-> error
  permissions -. 許可していない .-> error
  discovery --> metadata
```

上から順に説明します。
「トークンリクエストを解析する」は、変えていません。
その直後、クライアント認証より前に、WAG のブロックを一つ置きました。
WAG のトークンリクエストにはクライアント認証が要らないので、資格情報を送らないリクエストは、このブロックが「クライアントを認証する」を通さずに引き換えます。
資格情報を送ったリクエストは、これまでどおり「クライアントを認証する」が検証します。このステップも変えていません。
認証を通ったリクエストは、そのすぐ後に置いたもう一つの WAG のブロックが引き換えます。
どちらのブロックも、`grant_type` が jwt-bearer でないリクエストには応答せず、ほかのグラントの流れはこれまでと変わりません。

二つのブロックは、同じ引き換えの関数を呼びます。
アサーションの `typ` が `oauth-wag+jwt` でなければ、jwt-bearer を受けるほかの機能（`id-jag`）があれば後ろのブロックへ渡し、なければ拒否します。
`oauth-wag+jwt` のアサーションは、登録の照合、署名、クレームの順に検証し、登録の方針で許可する範囲を決めてから、アクセストークンを発行します。
どこかで失敗すると、誰が対処すべきかを書いた 400 のエラーを返します。

「メタデータを返す」と「WAG のプロファイルと jwt-bearer を載せる」の 2 つの箱は、トークンエンドポイントとは別の、メタデータのエンドポイントです。
返す処理は変えておらず、機能を有効にしたときに載せる値を足しました。

## したこと

Workload Authorization Grant（WAG、`draft-carleton-workload-authz-grant-02`）の認可サーバーの役割を、実験的な機能 `wag-draft-02` として足しました。
`maronn-oidc generate <framework> --enable wag-draft-02` で生成した OP のトークンエンドポイントは、信頼するように登録した Workload Identity Provider が署名したアサーション（`typ` が `oauth-wag+jwt` の JWT）を `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer` で受け付け、その Agent のアクセストークンを発行します。

Agent ごとのクライアントの登録は要りません。
管理者が Workload Identity Provider を一度登録すれば、その発行者が名指しした Agent は、初めてのアサーションでアクセストークンを得ます。
何を許可するかは、登録ごとの方針（`permissions`）が、アサーションのクレームから決めます。

地図のフローでは、地図の OP に登録したデモの Workload Identity Provider の WAG で、引き換えと、拒否される場合を試せます。

仕様は IETF の個人ドラフトの第 2 版で、変わりうるものです。
機能、パッケージの入口、関数、設定の名前のすべてに `wag-draft-02`（`WagDraft02`）を入れ、どの版に従っているかが名前から分かるようにしています。
既定では無効で、登録の一覧も空です。

## 背景

Agent を動かすプラットフォームは、一つの利用者の環境に多くの Agent を作っては消します。
Agent を一つずつ認可サーバーに登録するのは現実的でなく、実際には一つの資格情報を共有することになり、どの Agent が何をしたかを追えなくなります。
WAG では、プラットフォームの Workload Identity Provider が、Agent を一つ名指しした JWT を発行します。認可サーバーはその発行者を一度だけ信頼すれば済むので、この問題が解けます。

ドラフトは 2026 年 11 月に出たばかりで、試せる実装がまだ少ないので、このライブラリの方針（新しい仕様を早く動く形にする）に沿って、認可サーバーの役割を実験的な機能として足します。
Workload Identity Provider、Agent、リソースサーバーの役割は、この OP の外にあります。

## 実装方針

実装は 7 つの方針に分けました。
上から順に読むと、図の流れに沿って、リクエストの入口、アサーションの検証、許可する範囲、発行、失敗、メタデータの順に追え、最後に確かめ方とリリースを読みます。

1. [トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く](./token-endpoint-blocks/)：図の 2 つの WAG のブロックと、`typ` で振り分ける分かれ道を扱います。WAG のリクエストがどこでパイプラインに入るかを決める方針で、ほかの方針が説明する引き換えの関数は、ここで置いた 2 つのブロックから呼ばれます。クライアント認証のないリクエストを受けるケースと、`typ` で振り分けるケースが、この方針の下にあります。
2. [アサーションを、experimental の関数で一つずつ検証する](./verify-assertion/)：方針 1 のブロックが呼ぶ引き換えの関数のうち、図の「登録を照合する」「署名を検証する」「クレームを検証する」を扱います。検証を `@maronn-openid-connect/experimental/wag-draft-02` の関数に分けた理由も、ここに書きました。登録の照合、署名の鍵、必須のクレーム、`aud`、同じアサーションの再提示の 5 つのケースが、この方針の下にあります。
3. [登録の方針で、Agent に許可するリソースとスコープを決める](./grant-permissions/)：方針 2 で検証したクレームを、登録の方針に渡すところからです。図の「リソースとスコープを決める」を扱います。`resource` のないリクエスト、許可していないスコープ、`nickname` の 3 つのケースが、この方針の下にあります。
4. [Agent のアクセストークンを発行する](./issue-access-token/)：方針 3 が決めたリソースとスコープで、アクセストークンを発行するところです。図の「アクセストークンを発行する」を扱います。Agent を表す値、有効期間、リフレッシュトークンの 3 つのケースが、この方針の下にあります。
5. [失敗の説明に、誰が対処すべきかを書く](./explain-errors/)：方針 1 から 4 のどこかで検証に落ちたときに返すエラーです。図の「エラーを返す」を扱います。説明の書き分けを選んだケースが、この方針の下にあります。
6. [機能として、メタデータ、CLI、ドキュメントに載せる](./feature-and-metadata/)：方針 1 から 5 のコードを、CLI で生成できる機能にまとめるところです。図の「WAG のプロファイルと jwt-bearer を載せる」を扱います。メタデータに載せる値のケースが、この方針の下にあります。
7. [テストと地図で確かめ、リリースする](./checks-and-release/)：方針 1 から 6 が決めた振る舞いを、どのテストで確かめ、地図のフローでどう試せるようにしたかと、どのパッケージをどう出したかを扱います。OP の振る舞いを新しく決めるところがないので、ケースはありません。

この対応でしないことも、5 つ決めました。

1. 発行者のメタデータ（RFC 8414、OIDC Discovery）から `jwks_uri` を探すことはしません。
2. アクセストークンを DPoP の鍵に束縛しません。`dpop` の機能を一緒に有効にしても、WAG で発行するトークンは Bearer です。
3. 登録ごとに、Agent の数の上限を持ちません。
4. Workload Authorization Grant の発行（Workload Identity Provider の役割、`urn:ietf:params:oauth:token-type:wag`）は実装しません。Workload Identity Provider の役割は、この OP の外にあるからです。
5. `aud_tenant` クレームは読みません。

1 つ目は、発行者の鍵を定める §6.1 が、鍵の渡し方を三つ挙げているからです。

> A Workload Identity Provider may provide its public key via: a JWK
> Set [RFC7517] entered directly, a JWK Set URL the Authorization
> Server fetches over HTTPS [RFC9525], or the jwks_uri in metadata the
> issuer publishes under its issuer identifier ([RFC8414], Section 3 or
> [OIDC-DISCOVERY]).
>
> — WAG draft-02 §6.1

三つのうち、直接書いた JWK Set と JWK Set の URL の二つで登録できるので、三つ目の発行者のメタデータは使いません。

2 つ目の所持の証明は、ドラフトが未決の課題を並べる §9 に挙がっています。

> Proof of possession: the grant is a bearer assertion and no client
> authentication is required; whether to name a hardening (sender-
> constrained access tokens, authenticating the presenting instance,
> or the Platform authenticating as a client) and which, if any, to
> require.
>
> — WAG draft-02 §9

どの形で所持を証明させるかをドラフトが決めていないので、この版では束縛しません。

3 つ目の上限は、セキュリティの考慮を並べる §10 が、できることとして挙げているだけです。

> Agents are accepted on their first assertion, so the set of
> acceptable Agents grows at the Platform with no action at the
> Authorization Server, and each new Agent creates state there; an
> Authorization Server can cap new Agents per Workload Identity
> Provider registration.
>
> — WAG draft-02 §10

この OP が Agent ごとに持つ状態は、期限のあるアクセストークンのレコードだけなので、上限は持ちません。

5 つ目の `aud_tenant` は、マルチテナントを扱う §6.3 が、求めないと書いています。

> A Workload Identity Provider that knows the organization's identifier
> at the Authorization Server can carry it in the assertion, as the
> aud_tenant claim of [IDJAG], Section 3.1 does; this document does not
> require it.
>
> — WAG draft-02 §6.3

## 合意

人の確認はまだです。
相談したのは、選ぶ余地があった 8 つのケースだけです。
ほかの項目は、相談せずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR #304 で、この記録とケースの記録を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR で、人の依頼を受けて、地図のフローで WAG のケースを試せるようにした（方針 7）。地図の OP が Workload Identity Provider を登録できるよう、apps/hono に `WAG_DRAFT_02_REGISTRATIONS_JSON` を足した。
- 同じ PR に、台帳を対応、実装方針、ケースの三段にした PR #306 の main を取り込んだので、「実装の計画」の 19 項目を 7 つの実装方針のページに分け、全体像の図を足した。15 のケースの記録は、扱う実装方針の下へ移した。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだので、「しないこと」が節の番号だけで示していた §6.1、§9、§10、§6.3 の定めを、原文の引用にした。実装は変えていない。
- PR #313 で、文章の書き方の規則（`skills/japanese-writing`）に合わせて、背景の文から「という形で」を削り、文を二つに分けた。実装は変えていない。
