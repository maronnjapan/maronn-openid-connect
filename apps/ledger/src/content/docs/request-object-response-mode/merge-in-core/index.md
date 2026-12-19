---
title: "core で response_mode を上書きする"
description: core の mergeRequestObjectParams() が上書きするパラメータに response_mode を足した実装と、その形を選んだ理由。
status: implemented
focus: [merge]
prs: [295]
---

## このページを読む目的

この対応でコードの振る舞いを変えた、ただ 1 つの場所を読むページです。
core のどの関数をどう変えたかをコードで示し、ほかの形にしなかった理由を書きました。
[対応の全体](../) の図では、「クエリとリクエストオブジェクトを合わせる」にあたります。

## 判断してほしいこと

- `response_mode` を、core が上書きするパラメータの一覧に足す形でよいか。機能ごとにリクエストオブジェクトを読む形と比べています。
- 上書きするパラメータの一覧を、関数の中へ移したことに困る点がないか。
- この実装が決める OP の振る舞いを、「検討事項」の 2 つのケースに分けたことでよいか。

## いま見ているところ

リクエストオブジェクトを検証できた後で、その値をクエリの値に重ねるところです。
ここで `response_mode` を重ねておけば、次の「レスポンスモードを決める」は、重ねた後の値を読むだけで済みます。
読む側のコードは [方針 2](../response-mode-steps/) で扱います。

## 実装

### 合わせる処理が呼ばれるまで

認可エンドポイントは、リクエストオブジェクトの検証と、クエリと合わせる処理を、core に任せています。
呼び出しは次のようにつながります。

```mermaid
flowchart TD
  pipeline["processAuthorizationRequest()<br>OP の認可エンドポイントの処理"]
  step["resolveRequestObject()<br>OP の request-object 機能"]
  resolve["resolveRequestObjectParams()<br>core：検証して合わせる"]
  merge["mergeRequestObjectParams()<br>core：値を重ねる"]:::changed
  pipeline --> step
  step --> resolve
  resolve --> merge
```

上の 2 つは OP のアプリ（`apps/hono` と `apps/nextjs`）の関数で、下の 2 つは core（`apps/hono/src/oidc-provider/core`）の関数です。
Hono の OP も Next.js の OP も同じ core の関数を呼ぶので、core を変えれば両方に効きます。

core の `resolveRequestObjectParams()` は、リクエストオブジェクトの署名と形式を検証し、検証できたクレームだけを `mergeRequestObjectParams()` に渡します。
返す `effectiveParams` が、図の「合わせた結果」です。
リクエストオブジェクトが無いリクエストでは、最初の分岐でクエリの値をそのまま返します。

```ts title="apps/hono/src/oidc-provider/core/authorization-request.ts（resolveRequestObjectParams の抜粋）"
export async function resolveRequestObjectParams(
  params: AuthorizationRequestParams,
  options: ResolveRequestObjectOptions = {},
): Promise<ResolvedRequestObjectParams> {
  if (params.request === undefined) {
    return { effectiveParams: { ...params } };
  }

  let requestObjectClaims: Record<string, unknown>;
  try {
    requestObjectClaims = await parseRequestObject(params.request, {
      // …署名のアルゴリズムと鍵の指定
    });
  } catch (e) {
    // …検証できないときのエラー（方針 2 で扱う）
  }

  return {
    effectiveParams: mergeRequestObjectParams(params, requestObjectClaims),
    requestObjectClaims,
  };
}
```

### 変えたのは、上書きするパラメータの一覧

`mergeRequestObjectParams()` は、決まったパラメータだけを、リクエストオブジェクトの値で上書きします。
上書きするのは、リクエストオブジェクトの検証を定める OIDC Core 1.0 §6.3.3 が、次のように定めているからです。

> The Authorization Server MUST assemble the set of Authorization
> Request parameters to be used from the Request Object value and the
> OAuth 2.0 Authorization Request parameters (minus the "request" or
> "request_uri" parameters). If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used.
>
> — OIDC Core 1.0 §6.3.3

クエリとリクエストオブジェクトのパラメータを合わせ、両方にあるパラメータにはリクエストオブジェクトの値を使います。
条文はパラメータを区別していません。
ところが、上書きする一覧に `response_mode` が無かったので、リクエストオブジェクトの `response_mode` は捨てられていました。
PR #295 は、一覧に `response_mode` を足し、一覧を関数の中へ移しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/core/authorization-request.ts（PR #295 の差分の抜粋）"
-const REQUEST_OBJECT_OVERRIDE_KEYS = [
-  'redirect_uri',
-  'scope',
-  // …ほかの 13 個のパラメータ（response_mode は無い）
-] as const;
-
 export function mergeRequestObjectParams(
   params: AuthorizationRequestParams,
   roClaims: Record<string, unknown>,
 ): AuthorizationRequestParams {
+  const overrideKeys = [
+    'redirect_uri',
+    'scope',
+    'state',
+    'nonce',
+    'prompt',
+    'display',
+    'max_age',
+    'ui_locales',
+    'claims_locales',
+    'acr_values',
+    'login_hint',
+    'id_token_hint',
+    'audience',
+    'code_challenge',
+    'code_challenge_method',
+    'response_mode',
+  ] as const;
   const overrides: Record<string, string> = {};
-  for (const key of REQUEST_OBJECT_OVERRIDE_KEYS) {
+  for (const key of overrideKeys) {
     const value = roClaims[key];
     if (value === undefined) continue;
     if (typeof value === 'string') {
       overrides[key] = value;
     } else if (typeof value === 'number' || typeof value === 'boolean') {
       overrides[key] = String(value);
     }
     // 配列とオブジェクトは、一つの値をとるこれらのパラメータには使えないので無視する。
   }
   // …claims の扱い（変えていない）
   return { ...params, ...overrides };
 }
```

値の扱いは、一覧のほかのパラメータと同じです。
文字列ならそのまま使い、数値と真偽値は文字列に直し、配列とオブジェクトは無視します。
`response_type` と `client_id` が一覧に無いのは、クエリの値を正とし、リクエストオブジェクトとは一致だけを確かめるからです。

あわせて、認可リクエストのパラメータの型（`AuthorizationRequestParams`）に `response_mode` を足しました。
合わせた結果を読む側が、型を通して `response_mode` を読めるようにするためです。

```diff lang="ts" title="apps/hono/src/oidc-provider/core/authorization-request.ts（PR #295 の差分の抜粋）"
 export interface AuthorizationRequestParams {
   // …
   login_hint?: string;
   id_token_hint?: string;
+  response_mode?: string;
   // …
 }
```

### 一覧に足す形を選んだ理由

`response_mode` を読む機能は、`form_post`、インプリシットフローのフラグメント、JARM の 3 つです。
3 つとも、合わせた後のパラメータを受け取ります。
そのため、一覧に 1 行足すだけで、3 つの機能が同じ規則に従います。

機能ごとにリクエストオブジェクトのクレームを読む形もあります。
`dpop` 機能は、`dpop_jkt` をその形で読んでいます。
この形は採りませんでした。
`dpop_jkt` は 1 つの機能だけが読む拡張のパラメータですが、`response_mode` は OIDC Core 自身のパラメータで、`scope` や `prompt` と同じく、上に引いた §6.3.3 の規則が当たるからです。
機能ごとに読むと、同じ規則を 3 か所に書くことになります。

### 一覧を関数の中へ移した理由

一覧は、モジュールの最上位の定数でした。
このリポジトリの地図（`apps/map`）は、PR の変更を関数ごとに数えます。
最上位の定数の変更は「関数の外の変更」になるので、定数のままでは `mergeRequestObjectParams()` が「JSDoc だけ変えた」と表示され、届く先も、変更メモも、テストも求められませんでした。
一覧を読むのはこの関数だけなので、関数の本体へ移しました。

地図の側を直す形、つまり関数が読む最上位の値の変更をその関数の変更として数える形は採りません。
すべての PR の変更の数え方が変わるからです。

## 検討事項

この実装で、OP の振る舞いが 2 つ決まります。

1. [response_mode がリクエストオブジェクトにあるとき](./response-mode-in-request-object/)：一覧に `response_mode` を足した結果そのものです。クエリとリクエストオブジェクトのどちらの値で応答するかを決めます。上に引いた §6.3.3 が MUST で決めているので、選ぶ余地はないと見立て、合意を待たずに実装しました。
2. [JARM の response_mode がリクエストオブジェクトにあるとき](./jarm-response-mode-in-request-object/)：一覧に足すと、同じパラメータを読む JARM の判定にも効きます。JARM は実験的な機能なので、例外にして前の振る舞いを保つ道もありました。ケース 1 の規則を JARM にも当てるかを、実装の前に相談しています。

ケース 1 を先に読むと、ケース 2 が「同じ規則の例外を作るか」という問いだと分かります。

## 合意

人の確認はまだです。
この方針の実装のしかたは、相談せずに決めました。
実装の前に相談したのは、ケース 2 だけです。

## 経緯

- PR #295 で実装した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、対応の「実装の計画」の項目 1、2、4 と変更メモから、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 で、上書きの一覧の説明に、それが実装する OIDC Core 1.0 §6.3.3 の原文を足した。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
