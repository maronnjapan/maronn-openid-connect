---
title: "既存の OP で FAPI 2.0 の要件に合わせて設定する"
description: CLI で選ぶ設定が、クライアントの登録からトークンの失効までのどの処理に効くかを確認します。
status: implemented
prs: [ 314 ]
started: 2026-12-14
---

## このページを読む目的

CLI で選ぶ設定が、クライアントの登録からトークンの失効までのどの処理に効くかを確認します。
全体像を見た後は、登録と認証から順に実装方針を読んでください。

## 判断してほしいこと

認証と認可の処理を既存の各仕様で管理し、CLI で有効にする条件と、導入先が設定する鍵や前段の責任を分けられていますか。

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

`maronn-oidc generate hono --fapi2` で、機密クライアントの認証、PAR、S256 の PKCE、送信者制約を必須にした OP を生成します。署名付きの認可要求には `--enable request-object`、署名付きの認可応答には `--enable jarm` を加えます。両方を使う場合は `--enable request-object,jarm` と指定します。

PAR、JARM、署名付き照会、動的クライアント登録、CIBA の実装を `experimental` から各機能のディレクトリへ移しました。選択できる機能と設定は[移管した5機能の台帳](./extensions/)で確認できます。

生成後は通常の OP と同じ設定ファイルと処理を使います。前段で検証した証明書の渡し方、鍵、クライアント登録、認定表の各列に対応する設定は [設定手順と機能台帳](https://github.com/maronnjapan/maronn-openid-connect/blob/codex/fapi2-op-final/docs/fapi2-ledger.md) にまとめました。

## 背景

FAPI 2.0 は OAuth と関連仕様で使える方式や検証条件を絞ります。認可コードの検証やトークン発行を二か所で管理すると、修正が片方にしか反映されないおそれがあります。[生成した OP の設定](../fapi-2-0-foundation/) を利用し、追加の検証も PAR、署名、クライアント認証などの実装に置きました。実行時にプロファイル名で処理を切り替える箇所はありません。

## 実装方針

認証情報と認可の状態を受け渡す順に説明します。

1. [登録した認証方式と署名方式を公開する](./register/) — クライアント認証に使う鍵と、OP が応答に署名する鍵の用途を区別します。
2. [PAR を検証してから利用者の判断を取り込む](./authorize/) — 署名済みの要求からどの値を使い、登録された宛先にどの形式で返すかを示します。
3. [コード交換とトークン発行の条件を共有する](./token/) — 対話を伴う認可、更新、Client Credentials のどこで送信者が確かめられるかを示します。
4. [トークンの利用と失効を同じ状態で判定する](./resource/) — API と UserInfo が、トークンの有効性と利用を許した相手をどのように照合するかを追います。
5. [公式スイートから nginx と OP を通して確かめる](./checks/) — 試験用の鍵、テストユーザーのログイン、証明書の受け渡しとブラウザー操作の範囲を示します。
6. [関連する処理を生成した各機能の中で管理する](./extensions/) — 試験で使う OP と通常の生成で追加できる機能について、選び方と運用上の注意を整理します。

## 合意

- 2026-12-14：気になる点が返された。FAPI は各仕様の要件を厳しくしたものなので、専用のパッケージや feature を設けて同じ処理を二重管理したくない。CLI のオプションで各仕様の処理を選ぶか、既存の設定を使う手順書にしてほしい。
- 2026-12-15：気になる点が返された。parやjarmなどfapiに関わる実装をexperimentalからfeaturesの中に移管して。
- 2026-12-15：気になる点が返された。parやjarmなどと書いているのでそれだけじゃなくて、他のexperimentalにあるものも含むよ。fapiに関わるものはなるべくexperimentalから外すようにしてほしい

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) の初版では別の OP を実装しました。二重管理についての指摘を受け、その実装と公開用の入口を削除しました。CLI に設定をまとめ、適合試験も CLI で生成した OP で実行するように改めました。
- 関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
