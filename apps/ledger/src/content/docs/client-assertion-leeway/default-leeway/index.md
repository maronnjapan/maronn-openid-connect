---
title: "core の既定の許容を 30 秒にする"
description: core の DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS を 60 から 30 に変え、時刻の検査と jti を覚える期限に効かせる実装。
status: implemented
focus: [ times, jti ]
---

## このページを読む目的

[対応のページ](../) が決めた「既定の許容を 30 秒にする」を、core のどこで変え、その値がどの処理に効くかを、コードで確かめるページです。

## 判断してほしいこと

- 生成するコードを変えず、core の定数だけを変える形でよいか。
- 30 秒という値は、ケース [未来の iat と nbf を何秒まで受け付けるか](./future-iat-nbf/) で判断してください。

## いま見ているところ

図の「exp、iat、nbf を許容つきで確かめる」と「jti の再利用を断る」です。
手前では、生成したコードの `verifyPrivateKeyJwtAssertion()` が、アサーションを分解して `alg` を確かめ、core の `validateClientAssertionClaims()` に `clientId`、`aud` の候補、現在時刻を渡します。
許容の秒数は渡さないので、core の既定値が使われます。
この後に、署名の検証が続きます。

## 実装

### 既定値を変える

変えるのは、core の定数 1 つです。
JSDoc に、値を選んだ理由を書きました。

```diff lang="ts" title="apps/hono/src/oidc-provider/core/client-assertion.ts"
-/** クライアントアサーションの時刻（`exp`、`iat`、`nbf`）に許す時計のずれ（秒）の既定値。 */
-export const DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS = 60;
+/**
+ * クライアントアサーションの時刻（`exp`、`iat`、`nbf`）に許す時計のずれ（秒）の既定値。
+ *
+ * FAPI 2.0 Security Profile §5.3.2.1 は、10 秒先までの `iat` と `nbf` を受け付け、60 秒より先を拒否するよう求める。
+ * 60 秒ちょうどにすると、拒否すべき 60 秒より少し先のアサーションが、通信の遅れと時計のずれだけで受け付けられてしまう。
+ * 同じ節の NOTE 3 が、時計のずれを解消するのに要ると挙げる 30 秒を既定にする。
+ */
+export const DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS = 30;
```

### 既定値が効く 2 つの処理

既定値は `validateClientAssertionClaims()` で読まれ、時刻の検査と、`jti` を覚えておく期限の両方に使われます。
この関数は変えていません。

```ts title="apps/hono/src/oidc-provider/core/client-assertion.ts"
export function validateClientAssertionClaims(
  claims: Record<string, unknown>,
  policy: ClientAssertionClaimsPolicy,
): ValidatedClientAssertionClaims {
  const leewaySeconds = policy.leewaySeconds ?? DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS;
  validateClientAssertionSubject(claims, policy.clientId);
  validateClientAssertionAudience(claims, policy.audiences);
  const exp = validateClientAssertionTimes(claims, policy.now, leewaySeconds);
  const jti = requireClientAssertionJti(claims);
  return { jti, replayWindowEndsAt: Math.ceil(exp + leewaySeconds) };
}
```

時刻の検査では、`exp` が `now - 30` 以前のアサーションと、`iat` か `nbf` が `now + 30` より後のアサーションを断ります。
`jti` は、`exp` の 30 秒後まで覚えます。
許容を下げると、期限切れと判定されるアサーションが早まり、`jti` を覚える期間も同じだけ短くなります。
`jti` を覚える期間は、アサーションを受け付ける最後の時刻まで続くので、再利用を見逃す時間は生まれません。

### 採らなかった形

- **生成するコードの `ProviderConfig` に許容の設定を足す**：利用者が値を変えられますが、Hono と Next.js の雛形、6 つのサンプル、設定の検証を変える必要があります。既定値で FAPI 2.0 の範囲に収まるので、この対応では足しません。
- **未来の `iat` と `nbf` だけ許容を下げ、`exp` は 60 秒のままにする**：`validateClientAssertionTimes()` の引数を増やす必要があり、`exp` に許す時計のずれを、未来の時刻と別に決める理由が見つかりませんでした（[未来の iat と nbf を何秒まで受け付けるか](./future-iat-nbf/) の根拠を参照）。

## 検討事項

- [未来の iat と nbf を何秒まで受け付けるか](./future-iat-nbf/) — 定数の値そのものです。FAPI 2.0 は 10 秒以上 60 秒以下のどれでもよいとしているので、選ぶ余地があり、30 秒を推します。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、定数を 30 に変え、core のテストに 10 秒先を受け付けるテストと 31 秒先を断るテストを足しました。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
