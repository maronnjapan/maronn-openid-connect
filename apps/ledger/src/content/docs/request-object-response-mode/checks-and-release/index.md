---
title: "テストと Conformance で確かめ、リリースする"
description: リクエストオブジェクトの response_mode の振る舞いを、どのテストと検査で確かめたかと、確かめていない範囲、リリースの出し方。
status: implemented
focus: [merge, mode, opError, respond]
prs: [295]
---

## このページを読む目的

[方針 1](../merge-in-core/) と [方針 2](../response-mode-steps/) が決めた振る舞いを、どの検査がどこまで確かめているかを読むページです。
確かめていない範囲も、ここに書きました。
最後に、変更をどのパッケージのどの版で出したかを示します。

## 判断してほしいこと

- 確かめた範囲で足りるか。とくに、実行していない Conformance の検査を、そのままにしてよいか。
- リリースの出し方（core と cli を patch、2 つのパッケージの peer の下限を上げる）でよいか。

## いま見ているところ

この方針は、図の 1 か所ではなく、方針 1 と 2 が扱った部分をまとめて確かめます。
色を付けた箱は、テストが入力と出力を見ている部分です。
合わせる処理（core のテスト）、レスポンスモードの決定と認可レスポンス（OP のテストと Conformance）、検証できないときのエラー（OP のテスト）にあたります。

## 実装

### core のテストは、合わせる処理だけを確かめる

方針 1 で変えた `mergeRequestObjectParams()` を、関数だけで確かめます。
確かめるのは、リクエストオブジェクトの値がクエリの値に勝つこと、クエリに無い値を足すこと、配列やオブジェクトの値を無視することの 3 つです。

```ts title="apps/hono/src/oidc-provider/core/authorization-request.test.ts"
describe('response_mode', () => {
  it('should take the response_mode of the request object over the one of the query', () => {
    const merged = mergeRequestObjectParams(
      { client_id: 'ro-client', response_type: 'code', response_mode: 'fragment' },
      { response_mode: 'form_post' },
    );

    expect(merged.response_mode).toBe('form_post');
  });

  it('should add the response_mode of the request object to a query without one', () => {
    const merged = mergeRequestObjectParams(
      { client_id: 'ro-client', response_type: 'code' },
      { response_mode: 'query.jwt' },
    );

    expect(merged).toEqual({ client_id: 'ro-client', response_type: 'code', response_mode: 'query.jwt' });
  });

  // A response_mode names one mode: an array or an object is not a value of it.
  it('should keep the response_mode of the query when the claim is an array or an object', () => {
    const query: AuthorizationRequestParams = { client_id: 'ro-client', response_type: 'code', response_mode: 'fragment' };

    const fromArray = mergeRequestObjectParams(query, { response_mode: ['form_post'] });
    const fromObject = mergeRequestObjectParams(query, { response_mode: { mode: 'form_post' } });

    expect(fromArray.response_mode).toBe('fragment');
    expect(fromObject.response_mode).toBe('fragment');
  });
});
```

### OP のテストは、認可エンドポイントの応答を確かめる

core のテストだけでは、合わせた値が OP の応答に届くことまでは分かりません。
方針 2 で見たとおり、OP の側はコードを変えていないので、届くことはテストで確かめます。
Hono の `processAuthorizationRequest()` のテストに、`response_mode in the Request Object` というまとまりを足しました。

次のテストは、`response_mode=form_post` をリクエストオブジェクトの中にだけ置きます。
`prompt=none` でセッションが無いので、OP は `login_required` を返します。
そのエラーが、リダイレクトではなくフォームで返ることを確かめています。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts"
it('should post login_required when only the request object asks for form_post', async () => {
  const { db } = await providerWithClient();
  const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

  const outcome = await authorize(db, authorizationParams({ prompt: 'none', request }), { options });

  expect(outcome).toEqual({
    kind: 'authorization_response',
    response: { method: 'form_post', action: REDIRECT_URI, fields: LOGIN_REQUIRED },
  });
});
```

同じまとまりで、次のことも確かめています。

- クエリが `fragment` を求めていても、リクエストオブジェクトの `form_post` で認可コードを返す。
- 決めたモードをトランザクションに記録する。同意の後も同じモードで返すための記録である。
- リクエストオブジェクトの `response_type` がクエリと違うときのエラーも、そのモードで返す。
- インプリシットフローでも、リクエストオブジェクトの `form_post` を使う。
- リクエストオブジェクトの中だけに `query.jwt` があれば、JARM の JWT で返す。

検証できないリクエストオブジェクトには、どのモードも使わないことも確かめます。
次のテストでは、OP が署名のないリクエストオブジェクトを受け付けない設定になっています。
クエリとリクエストオブジェクトの両方が `form_post` を求めていても、結果は OP で応答するエラーになります。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts"
it('should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for', async () => {
  const { db } = await providerWithClient();
  const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

  expect(await authorize(db, authorizationParams({ response_mode: 'form_post', request }))).toEqual({
    kind: 'error',
    error: 'invalid_request_object',
    errorDescription: 'unsigned request object (alg=none) is not supported',
  });
});
```

Next.js の `GET /authorize` のテスト（`apps/nextjs/src/app/authorize/route.test.ts`）でも、`form_post`、JARM、検証できないリクエストオブジェクトの 3 つを確かめています。
どのテストがどのケースを支えるかは、それぞれのケースの「確かめ方」に書きました。

### Form Post OP のプランを Conformance に足す

この対応のきっかけは、OIDF Conformance Suite の Form Post OP のプランでした。
そこで、Form Post Basic OP、Form Post Implicit OP、Form Post Hybrid OP の 3 つのプランを、`tests/conformance` のハーネスに足しました。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
export const FORMPOST_BASIC_OP_TEST_PLAN =
  'oidcc-formpost-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

// …

  [
    'formpost-basic',
    {
      name: 'formpost-basic',
      displayName: 'Form Post Basic OP',
      testPlan: FORMPOST_BASIC_OP_TEST_PLAN,
      modules: BASIC_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-formpost-basic-op',
      clients: BASIC_OP_CLIENTS,
    },
  ],
```

`run-conformance` のラベルを付けた PR でも、3 つのプランを実行するようにしました。

```diff lang="yaml" title=".github/workflows/conformance.yml（PR #295 の差分の抜粋）"
-        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config"]') }}
+        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config","formpost-basic","formpost-implicit","formpost-hybrid"]') }}
```

`samples/hono-cloudflare` では、3 つのプランのすべての module が PASSED になりました。
確かめていない範囲は、次のとおりです。

- ほかの 3 つのサンプルでは、Form Post OP のプランを実行していません。
- manual review が必要な module は実行していません。
- JARM の検査（FAPI のプラン）は、このリポジトリでは実行していません。JARM の振る舞いは、OP のテストだけで確かめています。

### 台帳の検査が、OIDC Core 1.0 の引用も確かめるようにする

この対応のケースは、OIDC Core 1.0 を根拠にします。
台帳の検査（`lint-ledger`）は、記録が引用した条文を、リポジトリに置いた仕様の写しと一字一句照らし合わせます。
それまでは RFC の写しだけを読めたので、OpenID Foundation のテキスト版を写しに足し、名前から写しのファイルを引けるようにしました。

```js title="apps/ledger/scripts/lint-ledger.mjs（PR #295 の時点の抜粋）"
export const SPEC_FILES = {
  'OIDC Core 1.0': 'openid-connect-core-1_0.txt',
};

/** The file name of the copy of a spec, or undefined when no copy can be named. */
export function specFileOf(name) {
  const rfc = /^RFC (\d{4})$/.exec(name);
  return rfc ? `rfc${rfc[1]}.txt` : SPEC_FILES[name];
}
```

写しは `apps/ledger/specs/openid-connect-core-1_0.txt` にあります。
いまは、仕様の名前と写しの対応を `apps/ledger/specs.mjs` の `SPECS` にまとめ、検査と台帳のサイトの両方がそこから引きます。

### リリース

変更は、core と cli の patch で出しました。
振る舞いが変わるのは core で、cli は生成するコードの JSDoc が変わるからです。

```md title=".changeset/core-request-object-response-mode.md（PR #295、先頭）"
---
'@maronn-openid-connect/core': patch
'@maronn-openid-connect/cli': patch
---
```

core の版を上げるので、リリース契約に従い、core と組み合わせてビルドとテストをする experimental と google-login も、peer の下限を上げて patch で出しました。

```diff lang="json" title="packages/experimental/package.json、packages/google-login/package.json（PR #295 の差分）"
-    "@maronn-openid-connect/core": ">=0.12.0 <1.0.0"
+    "@maronn-openid-connect/core": ">=0.12.1 <1.0.0"
```

`response_mode` をリクエストオブジェクトに置かないクライアントへの応答は変わりません。
リクエストオブジェクトに `response_mode` を置くクライアントへの応答は、クエリの値か response type の既定のモードから、リクエストオブジェクトの値のモードに変わります。

## 検討事項

この方針の下にケースはありません。
テストと検査は、方針 1 と 2 のケースが決めた振る舞いを確かめるだけで、OP の振る舞いを新しく決めないからです。
確かめていない範囲と、リリースの出し方に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
テストの範囲、Conformance に足すプラン、リリースの出し方は、相談せずに決めました。

## 経緯

- PR #295 で、テスト、Conformance の 3 つのプラン、仕様の写し、changeset を足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、対応の「実装の計画」の項目 6 から 9 と、PR #295 の差分から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 で、仕様の名前と写しの対応が `apps/ledger/specs.mjs` へ移ったので、検査のコードの抜粋を PR #295 の時点のものと明記した。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
