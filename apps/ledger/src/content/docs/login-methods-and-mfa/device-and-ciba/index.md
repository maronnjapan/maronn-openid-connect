---
title: "デバイスと CIBA の承認の前に、判定関数に聞く"
description: デバイス認可グラントと CIBA の画面で、承認を受け付ける前に、済ませた方式を判定関数に渡し、足りなければ断るようにした実装。
status: implemented
focus: [ approval ]
prs: [345]
---

## このページを読む目的

デバイス認可グラントと CIBA の画面で、多要素認証の判定をどう行うかを、コードで確かめるためのページです。
判定に使う関数、デバイスの画面、CIBA の画面、パスワードを使わない OP の順に示します。
変えた仕組みを扱うページは、これが最後です。
次のページ [ガイドの例を動かして確かめ、CLI とドキュメントを揃える](../guide-and-cli/) は、ここまでの実装をどう確かめたかを扱います。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、次の点を確かめてください。

- CIBA の画面では、待っているリクエストのうち一つでも承認できれば、承認できないものも一緒に並べる形でよいか。承認できないリクエストは、承認のボタンを押したときに断ります。拒否はできます。
- 拒否するときは、判定関数に聞かない形でよいか。身に覚えのないリクエストを、方式が足りないエンドユーザーでも止められるようにするためです。
- `loginMethods` に `passwordLogin` を含めない OP では、2 つの画面のパスワードのフォームも受け付けない形でよいか。その OP のエンドユーザーは、先にアプリケーションからログインしておかないと、2 つの画面を使えません。

方式が足りないときに断ることは、2026-12-25 に会話で問い 4 として尋ね、人が選んだ案 A のとおりに実装しました。
ケース [方式が足りないセッションでは、デバイスと CIBA の承認を受け付けない](./refuse-approval-without-enough-methods/) で確かめてください。

## いま見ているところ

図の「デバイスと CIBA の承認を受け付ける」の箱です。
テレビのような入力の難しい機器や、電話の窓口のシステムが、クライアントとして OP にトークンを求め、エンドユーザーの承認を待っています。
エンドユーザーは、ブラウザで OP の専用の画面（`/device` か `/ciba`）を開き、承認します。
`/login` は通りません。
この箱は、承認する人の済ませた方式が足りているかを確かめてから、承認を記録します。
記録されると、待っていたクライアントにトークンが渡ります。

## 実装

2 つの機能は、CLI の `--enable` で加えたときだけ生成されます。
Next.js の雛形にも、同じ変更を加えました。
引いたコードでは、`comments.json` の説明を指す行（`// [^ID]`）を省きました。

### 2 つの画面が使う判定

`/login` と同じ `evaluateLoginPolicy()` を、セッションとリクエストの内容から呼ぶ関数を足しました。

```ts title="apps/hono/src/oidc-provider/login-policy.ts"
export async function sessionMeetsLoginPolicy(
  deps: Pick<ProviderDependencies, 'loginPolicy' | 'loginMethods'>,
  session: Pick<ProviderSession, 'subject' | 'loginMethods'>,
  requested: { clientId: string; scope: readonly string[]; acrValues?: string },
  request: SessionRequestInput,
): Promise<boolean> {
  const requirement = await evaluateLoginPolicy(deps, {
    subject: session.subject,
    completed: session.loginMethods ?? [],
    clientId: requested.clientId,
    scopes: requested.scope,
    requestedAcrValues: requested.acrValues,
    request,
  });
  return requirement.complete;
}
```

判定関数には、トークンを求めているクライアントの ID とスコープを渡します。
そのため、`/login` に書いた「このクライアントには TOTP も求める」という判定が、2 つの画面でもそのまま使えます。

足りないときは、どちらの画面でも同じエラーの画面を 403 で返します。

```ts title="apps/hono/src/oidc-provider/login-policy.ts"
export function missingLoginMethodsError(): { kind: 'error'; error: string; statusCode: number } {
  return {
    kind: 'error',
    error: 'Sign in from an application with every login method this provider requires, then try again.',
    statusCode: 403,
  };
}
```

### デバイスの画面

コードの入力、ログイン、承認の 3 つのフォームで、それぞれ確かめます。
承認を記録するところでは、承認のときだけ聞きます。

```ts title="apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts"
    if (decision === 'approve') {
      if (!(await sessionMeetsLoginPolicy(deps, session, record, input.request))) return missingLoginMethodsError();
```

コードを入力したところでも確かめるのは、承認の画面まで進んでから断られることを減らすためです。
画面を出した後に判定の条件が変わることもあるので、承認を記録する前の確認は省きません。

ログインのフォームでは、パスワードが正しくても、それだけでは足りないと判定関数が答えたら、セッションを作らずに断ります。

```ts title="apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts"
  const loginMethods = [completedPasswordLogin()];
  const isEnough = await sessionMeetsLoginPolicy(deps, { subject: user.sub, loginMethods }, record, input.request);
  if (!isEnough) return missingLoginMethodsError();

  const { sessionId } = await establishBrowserSession(deps, user.sub, loginMethods);
```

### CIBA の画面

CIBA の画面は、エンドユーザーを待っているリクエストを一覧にします。
クライアントが違えば判定の答えも違うので、リクエストごとに聞きます。

```ts title="apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/outcome.ts"
  const pending = await listPendingCibaRequests({ subject: session.subject, store: cibaStore });
  const canApprove = await Promise.all(
    pending.map((record) => sessionMeetsLoginPolicy(deps, session, record, request)),
  );
  if (pending.length > 0 && !canApprove.includes(true)) return missingLoginMethodsError();
```

承認できるリクエストが一つもなければ、一覧を出さずに断ります。
承認のフォームでは、デバイスの画面と同じに、承認を記録する前にもう一度確かめます。

### パスワードを使わない OP

2 つの画面のログインは、パスワードのフォームだけです。
`loginMethods` に `passwordLogin` を含めない OP では、このフォームも出さず、送られても確かめません。

```ts title="apps/hono/src/oidc-provider/endpoints/login/password-login.ts"
export function offersPasswordLogin(deps: Pick<ProviderDependencies, 'loginMethods'>): boolean {
  return deps.loginMethods.some(({ id }) => id === PASSWORD_LOGIN_ID);
}
```

パスキーだけでログインさせる OP に、パスワードで承認できる画面を残さないためです。

2 つの画面は、パスワードを `userStore.authenticate()` で確かめます。
OP の開発者が `passwordLogin` を自分の方式に差し替えても、その方式は呼びません。
パスワードの確かめ方を変えるときは、`userStore` を変えるようにガイドに書きました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [方式が足りないセッションでは、デバイスと CIBA の承認を受け付けない](./refuse-approval-without-enough-methods/)：上の「デバイスの画面」と「CIBA の画面」で、足りないときにどう応えるかから出てきた検討です。仕様は、承認の画面で求める方式を決めていません。2 つの画面でほかの方式も使えるようにする案もあったので、問い 4 として尋ね、断る案 A を人が選びました。

## 合意

人の確認はまだです。

## 経緯

- PR #345 で、記録を足し、実装した。
