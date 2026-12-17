---
title: "クライアントアサーションの時刻の許容を 30 秒にする"
description: core がクライアントアサーションの exp、iat、nbf に許す時計のずれの既定を、60 秒から 30 秒に下げる。
status: implemented
started: 2026-12-17
prs: [324]
---

## このページを読む目的

クライアントアサーションの時刻の検査で、時計のずれをどれだけ許すかを変える対応の全体を読むページです。
何を変え、なぜ変えるのかを読んだ後は、[core の既定の許容を 30 秒にする](./default-leeway/) で、変えるコードを確かめてください。

## 判断してほしいこと

- 既定を 30 秒にする値でよいか。値の候補と比べた結果は、ケース [未来の iat と nbf を何秒まで受け付けるか](./default-leeway/future-iat-nbf/) にあります。
- 生成するコードに設定を足さず、core の既定値だけを変える範囲でよいか。

## 全体像

```mermaid
flowchart TD
  endpoint["クライアントを認証するエンドポイント（トークン、PAR など）"] --> verify["生成したコードの verifyPrivateKeyJwtAssertion()"]
  verify --> claims["core の validateClientAssertionClaims()"]
  claims --> times["exp、iat、nbf を許容つきで確かめる"]:::changed
  times --> signature["署名を確かめる"]
  signature --> jti["jti の再利用を断る（許容の分だけ長く覚える）"]:::changed
```

クライアントを認証するエンドポイントは、`private_key_jwt` のクライアントに対して、生成したコードの `verifyPrivateKeyJwtAssertion()` を呼びます。
この関数は core の `validateClientAssertionClaims()` に許容の秒数を渡さないので、core の既定値（`DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS`）が使われます。
この対応は、その既定値を変えます。
既定値は、時刻の検査と、`jti` を覚えておく期限（`exp` に許容を足した時刻）の両方に使われるので、二つの箱に色を付けました。
エンドポイントと署名の検証は、許容の秒数を読まないので変わりません。

## したこと

core の `DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS` を 60 から 30 に下げました。
生成するコードと、設定の型は変えていません。

## 背景

OIDF の FAPI 2.0 の試験 `fapi2-security-profile-final-ensure-invalid-client-assertions-fail` は、`iat` と `nbf` を 62 秒先にしたアサーションを送り、拒否されることを確かめます。
許容が 60 秒だと、通信の遅れと時計のずれの合計が 2 秒を超えたときに、このアサーションが受け付けられます。
2026-12-17 に CLI で生成した OP を試験したとき、40 回のうち 1 回で受け付けられ、試験が落ちました。

FAPI 2.0 は、10 秒先までの `iat` と `nbf` を受け付け、60 秒より先を拒否するよう求めています。

> 1. to accommodate clock offsets, shall accept JWTs with an `iat` or `nbf` timestamp between 0 
>    and 10 seconds in the future but shall reject JWTs with an `iat` or `nbf` timestamp greater than
>    60 seconds in the future. See Note 3 for further details and rationale; and
>
> — FAPI 2.0 Security Profile §5.3.2.1

## 実装方針

変えるのは 1 つの定数なので、実装方針は 1 ページです。

- [core の既定の許容を 30 秒にする](./default-leeway/) — 定数を変える箇所と、その値が効く 2 つの処理（時刻の検査と `jti` を覚える期限）を、コードで示します。

生成するコードに許容の設定を足すことは、この対応ではしません。
既定値で FAPI 2.0 の範囲に収まるので、利用者が値を選ぶ必要がまだ見つかっていないからです。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- PR #324 で、既定の許容を 30 秒に下げ、core のテストを足しました。
