---
title: "既定で生成し、--disable で外せるようにする"
description: CLI で生成する OP が、RFC 8414 のメタデータのエンドポイントを既定で持つか、利用者が名指ししたときだけ持つかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - RFC 8414 §3
focus: [ oauth ]
agreed: { on: 2026-12-13, how: individual, where: chat, timing: before, chose: 案 A }
tests:
  - 'packages/cli/src/__tests__/cli.test.ts › run › oauth-authorization-server-metadata › should generate the authorization server metadata endpoint by default'
  - 'packages/cli/src/__tests__/cli.test.ts › run › oauth-authorization-server-metadata › should generate the Route Handler in its route group by default for Next.js'
  - 'packages/cli/src/__tests__/cli.test.ts › run › oauth-authorization-server-metadata › should leave the endpoint and the feature out with --disable'
  - 'packages/cli/src/__tests__/cli.test.ts › run › oauth-authorization-server-metadata › should leave the route group and the feature out with --disable for Next.js'
  - 'packages/cli/src/__tests__/features.test.ts › DEFAULT_FEATURES › should enable every stable feature and disable every experimental feature by default'
prs: [309]
---

## このページを読む目的

CLI で OP を生成した利用者が、何も指定しないときに、RFC 8414 のメタデータのエンドポイントを持つかを決めるページです。
案を比べて、どれにするかを選んでもらうために書きました。

## 判断してほしいこと

- 次の 3 つの案のどれにするかを選んでもらいました。推した案 A で合意し、そのとおり実装しました。
  - 案 A：stable の機能にし、既定で生成する。`--disable oauth-authorization-server-metadata` で外せる。
  - 案 B：extension の機能にし、`--enable oauth-authorization-server-metadata` を付けたときだけ生成する。
  - 案 C：機能にせず、`openid-configuration` と同じく、いつも生成する。

## いま見ているところ

図の「`/.well-known/oauth-authorization-server` で受ける」の箱を、生成物に入れるかどうかの判断です。
[親の実装方針](../)は、このエンドポイントを機能 `oauth-authorization-server-metadata` の `feature.ts` でルートとして登録する形を示しています。
CLI の機能の一覧（`packages/cli/src/registry.ts`）の `tier` が、既定で生成するかを決めます。
`stable` は既定で生成して `--disable` で外せ、`experimental` と `extension` は `--enable` を付けたときだけ生成します。
どのパスで受けるかは、[オリジンの直下の /.well-known/oauth-authorization-server で受ける](../well-known-path/)のケースで決め、このケースは、そのエンドポイントを既定で持つかだけを扱います。

## したこと

合意した案 A のとおり、機能 `oauth-authorization-server-metadata` を stable にして既定で生成し、`--disable oauth-authorization-server-metadata` で外せるようにしました。
CLI の機能の一覧では、stable の機能の最後（`hybrid-flow` の後ろ）に並べ、`DEFAULT_FEATURES` を `true` にしました。
外した生成物は、これまでと同じです（Next.js では、ルートグループ `app/(oauth-authorization-server-metadata)/` ごと生成しません）。

## 根拠

実装するのは、RFC 8414 のメタデータを返すエンドポイントを、生成する OP に入れるかどうかです。
これを決めるには、メタデータを公開するかを、仕様がどこまで決めているかを確かめる必要がありました。

**なぜこの条文を引くか**：メタデータを公開する認可サーバーが何をしなければならないかを定めるのは、RFC 8414 §3 の最初の段落です。

> Authorization servers supporting metadata MUST make a JSON document
> containing metadata as specified in Section 2 available at a path
> formed by inserting a well-known URI string into the authorization
> server's issuer identifier between the host component and the path
> component, if any.
>
> — RFC 8414 §3

**この条文から決まること**：メタデータに対応する（supporting metadata）認可サーバーは、well-known のパスで文書を返さなければなりません。
対応するかどうかは、認可サーバーが選ぶことで、この条文は決めていません。

この OP は、OIDC Discovery の `openid-configuration` で、すでにメタデータを公開しています。
RFC 8414 のパスでも公開するかは、仕様からは決まらず、選ぶ余地が残ります。
生成物の既定を変えると、再生成した利用者の OP に公開のエンドポイントが一つ増えるので、利用者の互換性にも響きます。

## 比べた案

- **案 A（推奨）：stable の機能にし、既定で生成する**。得るもの：何も指定しなくても、RFC 8414 のパスでメタデータを探すクライアント（MCP のクライアントや、WAG の Agent など）が、そのパスで OP を見つけられます。RFC 8414 は IETF の RFC で、生成するコードは `@maronn-openid-connect/core` だけを使うので、stable の条件にも合います。返すのは `openid-configuration` と同じ文書（[方針 2](../../document/) の推す案）なので、新しく知られる情報はありません。失うもの：再生成した利用者の OP に、公開のエンドポイントが一つ増えます。不要な利用者は `--disable` で外す必要があります。
- **案 B：extension の機能にし、`--enable` を付けたときだけ生成する**。得るもの：これまでの生成物は変わりません。失うもの：RFC 8414 のパスで探すクライアントに対応するには、利用者がこの機能を知って有効にする必要があります。extension は、生成コードに検査を持つもの（dpop）か、別のパッケージを引くもの（google-login）に使ってきたので、その分け方からも外れます。
- **案 C：機能にせず、いつも生成する**。得るもの：機能の一覧が増えず、どの OP も同じパスを持ちます。失うもの：利用者が外せません。依頼は「設定できるように」なので、それにも合いません。

## 確かめ方

CLI のテスト（先頭の `tests` 欄）で、既定の生成物にこの機能が入り、`--disable` で外れることを、Hono と Next.js の両方で確かめています。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

- 2026-12-13：会話で個別に「案 A」で合意した。既定で生成するかと、返す中身の 2 つとも推奨の案でよいと言った。この記録では、stable の機能 oauth-authorization-server-metadata として既定で生成し、--disable で外せるようにする案 A を選んだ。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、判断してほしいこと、したこと、確かめ方を実装に合わせて書き直し、パスのケースの題の変更に合わせてリンクの文を直した。案と合意は変えていない。
