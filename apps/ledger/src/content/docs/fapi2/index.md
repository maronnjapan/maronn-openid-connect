---
title: "FAPI 2.0 専用の OP で認可要求からトークンの失効までを扱う"
description: 専用の issuer に登録したクライアントについて、認可要求の受け付けからトークンの失効までを記録します。
status: implemented
prs: [314]
started: 2026-12-14
---

## このページを読む目的

専用の issuer に登録したクライアントについて、認可要求の受け付けからトークンの失効までを記録します。
全体像を見た後は、登録と認証から順に実装方針を読んでください。

## 判断してほしいこと

通常の OP と別の issuer で提供する範囲と、証明書の確認、ログイン、同意、共有ストアを導入先が担う範囲は明確ですか。

## 全体像

```mermaid
flowchart TD
  registration["鍵と認証方式の登録・公開"]:::changed --> auth["クライアント認証"]:::changed
  proxy["前段で証明書を検証"] --> auth
  auth --> par["PAR と要求署名の検証"]:::changed
  par --> login["アプリでログイン・同意"]
  login --> decision["認可結果の確定と応答署名"]:::changed
  decision --> exchange["コード交換"]:::changed
  auth --> exchange
  exchange --> issuance["送信者を指定して発行"]:::changed
  auth -->|更新・Client Credentials| issuance
  issuance --> verification["UserInfo・API の検証"]:::changed
  issuance --> revoke["照会と失効"]:::changed
  revoke --> verification
```

登録情報からクライアントを認証します。利用者の認可を伴う場合は、同意を得てからコードが発行されます。更新と Client Credentials はコード交換を通りません。証明書の検証は前段、ログインと同意は導入先のアプリで実施するため、図で色を付けていません。

## したこと

`@maronn-openid-connect/experimental/fapi2` を追加しました。認証方法と送信者制約を独立に選べます。要求と応答の署名はクライアントごとに設定します。登録例と運用上の注意はリポジトリの `docs/fapi2-ledger.md` にまとめました。

## 背景

[生成した OP の設定](../fapi-2-0-foundation/) は個別に切り替えられます。今回は PAR や署名方式の条件を全経路で共有するため、専用の Fetch ハンドラーを用意しました。既存の CLI や生成される OP の既定値は変えていません。

## 実装方針

認証情報と認可の状態を受け渡す順に説明します。

1. [登録した認証方式と署名方式を公開する](./register/) — クライアント認証に使う鍵と、OP が応答に署名する鍵の用途を区別します。
2. [PAR を検証してから利用者の判断を取り込む](./authorize/) — 署名済みの要求からどの値を使い、登録された宛先にどの形式で返すかを示します。
3. [コード交換とトークン発行の条件を共有する](./token/) — 対話を伴う認可、更新、Client Credentials のどこで送信者が確かめられるかを示します。
4. [トークンの利用と失効を同じ状態で判定する](./resource/) — API と UserInfo が、トークンの有効性と利用を許した相手をどのように照合するかを追います。
5. [公式スイートから nginx と OP を通して確かめる](./checks/) — 試験用の鍵、ログイン済みの固定ユーザー、証明書の受け渡しとブラウザー操作の範囲を示します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、専用 OP と公式スイートの試験用アプリを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
