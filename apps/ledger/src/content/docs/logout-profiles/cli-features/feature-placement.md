---
title: "ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる"
description: CLI で生成する OP に、RP-Initiated Logout、Back-Channel Logout、Front-Channel Logout、Session Management の処理をどこから入れ、既定で生成するかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC RP-Initiated Logout 1.0 §1
  - OIDC Session Management 1.0 §1
  - OIDC Front-Channel Logout 1.0 §1
  - OIDC Back-Channel Logout 1.0 §1
focus: [ discovery, check, frontchannel, backchannel ]
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

ログアウトの 4 つの機能の処理を、`@maronn-openid-connect/experimental` のパッケージに置くか、生成する各機能のディレクトリに置くかを決めたページです。
あわせて、4 つの機能を既定で生成するか、`--enable` で選んだときだけ生成するかも決めました。
読むと、比べた案と、人が選んだ案と、その理由が分かります。

## 判断してほしいこと

このケースは、2026-12-15 に会話で尋ね、人が案 A を選びました。
`rp-initiated-logout` も含めた 4 つの機能の処理を各機能のディレクトリへ移し、4 つとも、`--enable` で選んだときだけ生成する extension の段にする案です。
このケースで、人に判断してほしいことは残っていません。

## いま見ているところ

図の 4 つの箱は、どれも、ログアウトの機能を有効にしたときだけ OP に現れる部分です。
このケースは、箱の中の処理を、どのパッケージのコードが受け持つかを扱います。

このケースは、[親の実装方針](../) の registry の項目から出てきた検討です。
`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` は、機能ごとに、生成の段（`tier`）と、生成した OP が依存するパッケージ（`packages`）を持ちます。
実装した時点では、4 つの機能はどれも experimental の段で、`packages` に `@maronn-openid-connect/experimental` を挙げていました。
人が会話で、experimental にする意義が分からず、全部 apps の features に含めればよいのではないかと返したので、このケースを足しました。

機能をいくつに分け、どの機能を前提にするかは、ケース [ログアウトのプロファイルごとに機能を分ける](./feature-split/) が決めています。
このケースは、その分け方を変えず、分けた機能の処理の置き場所と、既定で生成するかだけを決めます。

## したこと

人が選んだ案 A を、次のとおり実装します。

- `packages/experimental/src/` の 4 つのディレクトリ（`rp-initiated-logout`、`backchannel-logout`、`frontchannel-logout`、`session-management`）の関数とテストを、Hono の `features/<機能名>/` と Next.js の `_oidc-provider/features/<機能名>/` へ移す。生成した OP は、ログアウトの機能のために `@maronn-openid-connect/experimental` を使わなくなる。
- registry の 4 つの項目を、`tier: 'extension'`、`packages: []` にする。どの機能も、これまでどおり既定では生成されず、`--enable` で名指したときだけ生成される。前提の機能（`requires`）は変えない。
- `@maronn-openid-connect/experimental` から、4 つの subpath を消す。`backchannel-logout`、`frontchannel-logout`、`session-management` の 3 つは、この対応で足してまだ公開していない subpath である。`rp-initiated-logout` は公開した subpath なので、消すことは、このパッケージを使う利用者にとって壊れる変更になる。移し方は、PR #314 で PAR などを移したときと同じく、changeset と README に書く。
- ライブラリのドキュメントの 4 つのページを、Experimental の節からガイドの節へ移す。

## 根拠

決めるのは、4 つの仕様の処理を、API が安定していないと断って公開するパッケージに置くかと、CLI が既定で生成するかです。
これを決めるには、4 つの仕様が、OP に、ほかの仕様との組み合わせを求めているかを確かめる必要がありました。
組み合わせを求めていれば、どれかを既定で生成するとき、組み合わせる仕様も既定で生成することになるからです。

**なぜこの条文を引くか**：RP-Initiated Logout 1.0 が、ほかのログアウトの仕様とどう関わるかは、序論の最後にあります。

> This specification can be used separately from or in combination with
> OpenID Connect Session Management 1.0 [OpenID.Session], OpenID
> Connect Front-Channel Logout 1.0 [OpenID.FrontChannel], and/or OpenID
> Connect Back-Channel Logout 1.0 [OpenID.BackChannel].
>
> — OIDC RP-Initiated Logout 1.0 §1

**この条文から決まること**：RP-Initiated Logout は、ほかの 3 つの仕様と別に使えます。
RP-Initiated Logout を持たない OP も、OpenID Connect の OP として認められます。
OP がこの仕様を持つかは、OP を作る人が選べます。

**なぜこの条文を引くか**：Session Management 1.0 の序論の最後の段落も、ほかの 3 つの仕様との関わりを書いています。
最後の文の「ほかの 3 つの仕様」が何を指すかは、前の文に書かれているので、段落の全体を引きます。

> Both this specification and the OpenID Connect Front-Channel Logout
> 1.0 [OpenID.FrontChannel] specification use front-channel
> communication, which communicate logout requests from the OP to RPs
> via the User Agent.  In contrast, the OpenID Connect Back-Channel
> Logout 1.0 [OpenID.BackChannel] specification uses direct back-
> channel communication between the OP and RPs being logged out.  The
> OpenID Connect RP-Initiated Logout 1.0 [OpenID.RPInitiated]
> specification complements these specifications by defining a
> mechanism for a Relying Party to request that an OpenID Provider log
> out the End-User.  This specification can be used separately from or
> in combination with these other three specifications.
>
> — OIDC Session Management 1.0 §1

**この条文から決まること**：Session Management も、ほかの 3 つの仕様と別に使えます。

**なぜこの条文を引くか**：Front-Channel Logout 1.0 も、序論の最後に、ほかの仕様との関わりを書いています。

> This specification can be used separately from or in combination with
> OpenID Connect RP-Initiated Logout 1.0, OpenID Connect Session
> Management 1.0, and/or OpenID Connect Back-Channel Logout 1.0.
>
> — OIDC Front-Channel Logout 1.0 §1

**この条文から決まること**：Front-Channel Logout も、ほかの 3 つの仕様と別に使えます。

**なぜこの条文を引くか**：Back-Channel Logout 1.0 の序論にも、同じ形の文があります。

> This specification can be used separately from or in combination with
> OpenID Connect RP-Initiated Logout 1.0, OpenID Connect Session
> Management 1.0, and/or OpenID Connect Front-Channel Logout 1.0.
>
> — OIDC Back-Channel Logout 1.0 §1

**この条文から決まること**：Back-Channel Logout も、ほかの 3 つの仕様と別に使えます。

引いた条文を合わせて読むと、4 つの仕様は、どれも OP が選んで持つ仕様で、どれかを持つことを求めてはいません。
そのため、既定で生成するかは OP の側で選べます。
処理をどのパッケージに置くかは、仕様が決めることではありません。
どちらにも選ぶ余地が残ります。

選ぶときには、仕様の外の次の事実を比べました。

- 4 つの仕様は、どれも OpenID Foundation の Final です（RP-Initiated Logout 1.0、Session Management 1.0、Front-Channel Logout 1.0 は 2022-09-12、Back-Channel Logout 1.0 の errata set 1 は 2023-12-15）。
- `@maronn-openid-connect/experimental` の README は、このパッケージの API が安定せず、マイナーリリースでも壊れる変更が入ることがあると書いています。
- PR #314 で、PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA の処理は、experimental のパッケージから各機能のディレクトリへ移され、extension の段になりました。
- 4 つの機能のディレクトリは、Hono と Next.js の生成元にもうあり、experimental のパッケージに置いていたのは、HTTP にもストアにも触れない小さな関数だけです。

## 比べた案

- **案 A（推奨）**：`rp-initiated-logout` も含めた 4 つの機能の処理を各機能のディレクトリへ移し、4 つとも extension の段にして、`--enable` で選んだときだけ生成する。Final の仕様に従う処理を、API が安定していないと断るパッケージに置かずに済み、PR #314 で移した機能と同じ形にそろう。生成した OP の利用者は、処理を自分のコードとして読んで直せる。代わりに、公開した `rp-initiated-logout` の subpath を消すので、それを直接 import している利用者は、新しい CLI で生成し直すことになる。
- **案 B**：案 A と同じく 4 つとも移し、stable の段にして、既定で生成する。ログアウトを使いたい利用者は `--enable` を書かずに済む。代わりに、CLI で生成するすべての OP に、`end_session_endpoint`、ID Token の `sid`、スクリプトから読める Cookie `oidc_browser_state`、check_session_iframe のルート、RP への外向きの送信が入る。FAPI 2.0 の認定計画で `sid` について出る WARNING も、すべての OP で出るようになる。
- **案 C**：足した 3 つの機能だけを移し、`rp-initiated-logout` は experimental に残す。公開した subpath は消さずに済む。代わりに、experimental でない 3 つの機能が、experimental の機能を前提にする形が残る。
- **案 D**：4 つとも experimental のままにする。いまの実装を変えずに済む。代わりに、Final の仕様に従う処理を、API が安定していないと断るパッケージに置き続けることになり、PR #314 の形とも食い違う。

## 確かめ方

CLI のテスト（`packages/cli/src/__tests__/features.test.ts` と `cli.test.ts`）で、4 つの機能が extension の段に並び、既定では生成されず、`--enable` で名指したときだけ生成されることを確かめます。
生成した OP の `package.json` と import に `@maronn-openid-connect/experimental` が入らないことも、CLI のテストで確かめます。
移した関数のテストは、移した先の Hono と Next.js の各機能のディレクトリで走ります。

OIDF Conformance Suite には、処理の置き場所や CLI の段を確かめる検査はありません。
OP の振る舞いは変えないので、[ログアウトの認定計画を手元と CI で走らせる実装方針](../../conformance/) の 4 つの認定計画が、移した後も同じ結果になることを確かめます。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。全部（rp-initiated-logout も含めた 4 つの機能）を features の方に置いてほしい。既定では生成せず、--enable で選んだときだけ生成する形でいきたい。

## 経緯

- PR #320 で、記録を足した。
