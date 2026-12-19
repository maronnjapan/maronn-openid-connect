---
title: "OP は合わせたパラメータからレスポンスモードを決める"
description: OP の認可エンドポイントのコードを変えずに、リクエストオブジェクトの response_mode が効くようになる理由と、検証できないときにレスポンスモードを使わない理由。
status: implemented
focus: [verify, opError, mode]
prs: [295]
---

## このページを読む目的

[方針 1](../merge-in-core/) で core が合わせたパラメータを、OP の側がどう受け取るかを読むページです。
OP のコードは変えていません。
変えなくても振る舞いが変わる理由と、リクエストオブジェクトを検証できないときにレスポンスモードを使わない理由を、認可エンドポイントのコードで示します。

## 判断してほしいこと

- OP の側のコードを変えず、関数の説明（JSDoc）だけを直す、という進め方でよいか。
- 検証できないリクエストオブジェクトのエラーを、この対応では変えないことでよいか。細かな判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の 2 つの場所を扱います。
1 つは、合わせた結果を受け取る「レスポンスモードを決める」です。
もう 1 つは、リクエストオブジェクトを検証できなかったときの分かれ道と、その先の「OP でエラーを返す」です。
どちらも、認可エンドポイントの処理を順に並べた 1 つの関数の中にあります。

## 実装

### レスポンスモードを決める関数は、合わせた後のパラメータを受け取る

認可エンドポイントの処理は、`processAuthorizationRequest()` に上から順に並んでいます。
リクエストオブジェクトを扱う行と、レスポンスモードを決める行を抜き出すと、次のようになります。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/pipeline.ts（抜粋）"
export async function processAuthorizationRequest(
  deps: ProviderDependencies,
  request: Request,
  edge: ProviderEdge,
): Promise<AuthorizationOutcome> {
  let responseMode: AuthorizationResponseMode | undefined;
  try {
    // …リクエストの解析、クライアントの特定、request_uri の取得

    // [resolve-request-object] (feature: request-object) リクエストオブジェクトを検証し、その値で上書きする — OIDC Core 1.0 §6.1
    const { effectiveParams, requestObjectClaims } = await resolveRequestObject(deps, params, client);

    // [resolve-redirect-uri] redirect_uri を確定し、エラーの返し先を決める — OIDC Core 1.0 §3.1.2.1 / RFC 6749 §4.1.2.1
    const { redirectUri, state } = resolveRedirectTarget(effectiveParams ?? params, client);

    // [resolve-jarm-response-mode] (feature: jarm) response_mode=query.jwt を解釈する — JARM §2.3 / §3
    responseMode ??= resolveJarmResponseContext(deps, effectiveParams ?? params, client, redirectUri, state, issuer);

    // [resolve-form-post-response-mode] (feature: form-post-response-mode) response_mode=form_post を解釈する — OAuth 2.0 Form Post Response Mode §2
    responseMode ??= resolveFormPostResponseContext(effectiveParams ?? params, issuer);

    // [resolve-fragment-response-mode] (feature: implicit-flow) インプリシットフローをフラグメントで返す — OAuth 2.0 Multiple Response Type Encoding Practices §2.1 / §3 / §5
    responseMode ??= resolveFragmentResponseContext(effectiveParams ?? params, issuer);

    // …パラメータの検証、認証、同意、認可コードの発行（どれも responseMode を受け取る）
  } catch (error) {
    return authorizationErrorOutcome(deps, error, responseMode);
  }
}
```

`resolveRequestObject()` が返す `effectiveParams` は、方針 1 の `mergeRequestObjectParams()` が作った、合わせた後のパラメータです。
レスポンスモードを決める 3 つの関数は、どれもこの `effectiveParams` を受け取ります。
`??=` は、まだ決まっていないときだけ代入するので、JARM、`form_post`、フラグメントの順に見て、最初に応答した機能のモードに決まります。
どの機能も応答しなければ `undefined` のままで、パラメータをクエリに付ける通常の認可レスポンスになります。

3 つの関数は、受け取ったパラメータの `response_mode` を読むだけです。
`form_post` の関数を例に示します。

```ts title="apps/hono/src/oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode.ts"
export function resolveFormPostResponseContext(
  params: AuthorizationRequestParams,
  issuer: string,
): AuthorizationResponseMode | undefined {
  const requested = (params as { response_mode?: unknown }).response_mode;
  if (requested !== FORM_POST_RESPONSE_MODE_NAME) return undefined;
  return createFormPostResponseMode({ issuer });
}
```

これまでは、合わせた後のパラメータに入る `response_mode` が、いつもクエリの値でした。
方針 1 の変更で、リクエストオブジェクトに `response_mode` があればその値が入るようになります。
そのため、この関数を変えなくても、リクエストオブジェクトの `form_post` に応答します。
JARM とフラグメントの関数も同じです。

### 直したのは、関数の説明だけ

3 つの関数の JSDoc は、リクエストオブジェクトの `response_mode` を判定に使わない、と書いていました。
方針 1 の変更でこの説明が事実と合わなくなるので、受け取るパラメータにリクエストオブジェクトの値が入る、という説明に直しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode.ts（PR #295 の差分）"
- * リクエストオブジェクトの `response_mode` は判定に使われない。
- * パイプラインはリクエストオブジェクトのクレームでクエリの値を上書きしたパラメータを渡すが（OIDC Core 1.0 §6.1）、core の `mergeRequestObjectParams()` が上書きするパラメータに `response_mode` は含まれないためである。
+ * パイプラインは、リクエストオブジェクトのクレームでクエリの値を上書きしたパラメータを渡す（core の `mergeRequestObjectParams()`）。
+ * そのため、リクエストオブジェクトに `response_mode` があればその値で判定し、クエリの値は使わない（OIDC Core 1.0 §6.3.3）。
  *
  * @spec OAuth 2.0 Form Post Response Mode §2
+ * @spec OIDC Core 1.0 §6.3.3
  */
 export function resolveFormPostResponseContext(
```

同じ直しを、Hono の `resolveJarmResponseContext()` と `resolveFragmentResponseContext()`、Next.js の同じ名前の 3 つの関数（`apps/nextjs/src/app/_oidc-provider/features/` の下）にも入れました。
`samples/` は手で直さず、CLI から再生成しています。

### 検証できないときは、レスポンスモードが決まる前に抜ける

上のコードで、`resolveRequestObject()` は、レスポンスモードを決める 3 行より前にあります。
リクエストオブジェクトを検証できないと、core の `resolveRequestObjectParams()` がここでエラーを投げます。

```ts title="apps/hono/src/oidc-provider/core/authorization-request.ts（resolveRequestObjectParams の抜粋）"
  } catch (e) {
    if (e instanceof RequestObjectError) {
      // 不正なリクエストオブジェクトは `invalid_request_object` で報告する（OIDC Core 1.0 §6.3）。
      // リクエストオブジェクトを直すべきことを、`request` パラメータの使用をやめるべきことを示す `request_not_supported` と区別して伝えるためである。
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequestObject,
        e.message,
      );
    }
    throw e;
  }
```

このエラーは、リダイレクト先（`redirectUri`）を持ちません。
投げた時点では `responseMode` も `undefined` のままです。
エラーを処理結果に変える `authorizationErrorOutcome()` は、リダイレクト先が無いエラーを、OP で応答する結果にします。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/respond-error.ts（抜粋）"
  if (error instanceof AuthorizationError) {
    if (error.redirectUri) {
      return {
        kind: 'authorization_response',
        response: await buildErrorResponse(
          responseMode,
          error.redirectUri,
          error.error,
          error.state,
          error.errorDescription,
          deps.config.issuer,
        ),
      };
    }
    // リダイレクトできないエラーは、リクエストの `redirect_uri` へリダイレクトせず、OP で応答する結果にする（OIDC Core 1.0 §3.1.2.2）。
    // `page.ts` は、`Accept: application/json` の呼び出し元には JSON の OAuth のエラーレスポンスで、ブラウザには OP のエラー画面で応答する。
    return { kind: 'error', error: error.error, errorDescription: error.errorDescription };
  }
  return { kind: 'server_error' };
```

このため、検証できないリクエストオブジェクトのエラーは、クエリやリクエストオブジェクトがどのレスポンスモードを求めていても、OP のエラー画面か JSON で返ります。
この振る舞いは、台帳より前から実装していたものです。
この対応がレスポンスモードの決まり方を変えるので、変えない部分として、この対応の中で記録しました。

反対に、検証できた後に見つけたエラーは、`redirectUri` と `responseMode` が決まった後に投げられます。
そのため、リクエストオブジェクトの `redirect_uri` へ、その `response_mode` で返ります。
この振る舞いは、方針 1 のケース [response_mode がリクエストオブジェクトにあるとき](../merge-in-core/response-mode-in-request-object/) が扱います。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [リクエストオブジェクトを検証できないとき](./unverifiable-request-object/)：上の「検証できないときは、レスポンスモードが決まる前に抜ける」の振る舞いです。エラーを返すことは仕様が決めていますが、検証できないリクエストオブジェクトの `redirect_uri` へ返してよいかは、エラーの返し先を定める条文の読み方で分かれます。条文の原文は、ケースの根拠に引きました。クエリの `redirect_uri` へリダイレクトで返す案と比べ、いまの実装のままにすることを相談しました。

## 合意

人の確認はまだです。
OP の側のコードを変えないことと、JSDoc の直し方は、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #295 で、3 つの関数の JSDoc を直した。コードは変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、対応の「実装の計画」の項目 3、5 と変更メモから、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 で、検討事項の「仕様はどこへ返すかを書いていない」という説明を、条文の読み方で分かれるという説明に直した。エラーの返し先を定める条文があるのに、無いと読める書き方だったため。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
