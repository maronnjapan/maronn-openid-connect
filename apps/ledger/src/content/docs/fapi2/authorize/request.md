---
title: "署名した認可要求の宛先と有効期間を調べる"
description: 署名に加えて宛先、開始時刻、終了時刻を検査します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Message Signing §5.3.1
focus: [ par, decision ]
tests:
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › rejects unsigned, tampered, expired and misdirected JAR and JARM downgrades"
---

## このページを読む目的

OP 宛ての署名付き要求をいつまで受け付けるか確認します。

## 判断してほしいこと

署名に加えて宛先、開始時刻、終了時刻を検査します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authorization.ts の signedRequest が署名の中から認可の値を取り出し、通常の PAR と共通の検査に渡します。

## したこと

署名に加えて宛先、開始時刻、終了時刻を検査します。認証情報を除く認可の値は署名の内側から取得します。

## 根拠

JAR の検証鍵を登録したクライアントが認可要求を送ります。

**なぜこの条文を引くか**　署名した認可要求を検証する箇所です。どの値を検査するかを確認します。

> shall support, require use of, and verify signed request objects according to JAR [@!RFC9101] at the PAR endpoint [@!RFC9126]; 2. shall require the aud claim in the request object to be, or to be an array containing, the authorization server's issuer identifier URL; 3. shall require the request object to contain an `nbf` claim that is no longer than 60 minutes in the past; and 4. shall require the request object to contain an `exp` claim that has a lifetime of no longer than 60 minutes after the `nbf` claim; 5. shall accept request objects with `typ` header parameter with a value `oauth-authz-req+jwt`.
>
> — FAPI 2.0 Message Signing §5.3.1

**この条文から決まること**　有効な署名だけで認可せず、issuer と時刻の条件も検査します。

開始時刻の上限と有効期間は別々に検査します。終了時刻がまだ来ていないだけでは受け付けられません。

## 確かめ方

署名の改変、別の宛先、開始時刻の欠落、1時間を超える有効期間を拒否し、正しい typ を受け付けることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、署名した認可要求の宛先と有効期間を調べるケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
