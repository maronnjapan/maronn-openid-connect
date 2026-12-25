---
title: "ログインを終えるかを判定関数に聞き、足りない方式を続けて求める"
description: 方式を一つ済ませるたびに OP の開発者の関数に聞き、足りない方式があれば、途中の状態をトランザクションに残してログイン画面に戻すようにした実装。
status: implemented
focus: [ policy ]
prs: [345]
---

## このページを読む目的

多要素認証のために、ログインの途中で判定関数を呼び、足りない方式を続けて求める処理を、コードで確かめるためのページです。
判定関数の型、答えの確かめ方、途中の状態の残し方、手順の並びの順に示します。
読んだ後は、同じ判定関数をログイン済みのブラウザに使う次のページ、[ログイン済みのブラウザでも、判定関数に聞く](../existing-session/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、次の点を確かめてください。

- 2 つ目の方式が、1 つ目と違うエンドユーザーを示したら、403 の画面を出し、アプリケーションからやり直してもらう形でよいか。
- すべての方式を済ませるまで、ブラウザのセッションを作らない形でよいか。`prompt=login` で入り直すときの前のセッションも、済ませるまで残ります。途中でやめたエンドユーザーは、前のセッションのまま使い続けられます。
- 判定関数の答えが決めた形に合わないときに、例外を投げてログインを止める形でよいか。設定にない方式の `id` を答えたときも同じです。

判定関数が受け取る値と、答えの形は、ケース [多要素認証をするかを、OP の開発者の関数に判定させる](./decide-with-function/) で確かめてください。

## いま見ているところ

図の「ログインを終えてよいか、判定関数に聞く」の箱です。
この対応で足しました。
手前では、前のページで示した `authenticate-user` ステップが、方式を一つ済ませたエンドユーザーを確かめています。
この箱は、済ませた方式の一覧を判定関数に渡します。
次の方式が要るなら、ログイン画面に戻します。
終えてよければ、「ブラウザのセッションを作る」へ進みます。

## 実装

`login-policy.ts`、`login-progress.ts`、`decide-login-completion.ts` は、この対応で足したファイルです。
Next.js の雛形にも、import の書き方のほかは同じファイルを置きました。
引いたコードでは、`comments.json` の説明を指す行（`// [^ID]`）を省きました。

### 判定関数の型

```ts title="apps/hono/src/oidc-provider/login-policy.ts"
export interface LoginPolicyInput {
  subject: string;
  completed: readonly CompletedLoginMethod[];
  clientId: string;
  scopes: readonly string[];
  requestedAcrValues: string | undefined;
  request: SessionRequestInput;
}

export type LoginPolicyDecision = { complete: true } | { next: readonly string[] };

export type LoginPolicy = (input: LoginPolicyInput) => LoginPolicyDecision | Promise<LoginPolicyDecision>;
```

`completed` には、済ませた方式の `id`、`amr`、済ませた時刻が、済ませた順に並びます。
答えは、ログインを終えてよいことを示す `{ complete: true }` か、次に使える方式の `id` を並べた `{ next: [...] }` です。
`next` に 2 つ以上並べると、エンドユーザーがその中から一つを選べます。

### 関数を呼び、答えを確かめる

```ts title="apps/hono/src/oidc-provider/login-policy.ts"
  if (deps.loginPolicy === undefined) return { complete: true };
  if (input.completed.length === 0) return { complete: false, next: undefined };

  const decision = await deps.loginPolicy(input);
  if ('complete' in decision && decision.complete === true) return { complete: true };

  const next = 'next' in decision ? decision.next : [];
  if (next.length === 0) {
    throw new Error('loginPolicy must return { complete: true }, or { next } with at least one login method');
  }
  const unknown = next.filter((id) => !deps.loginMethods.some((method) => method.id === id));
  if (unknown.length > 0) {
    throw new Error(`loginPolicy asked for login methods that are not configured: ${unknown.join(', ')}`);
  }
  return { complete: false, next };
```

判定関数を渡さない OP では、一つの方式でログインが終わります。
答えが `complete: true` でないかぎり、ログインを終えません。
`next` が空のときや、設定にない `id` があるときは、例外を投げます。
判定関数の書き間違いで、多要素認証を求めないままログインが終わることを防ぐためです。

### 方式を一つ済ませるたびに聞く

`authenticate-user` ステップの後に、`decide-login-completion` ステップを足しました。

```ts title="apps/hono/src/oidc-provider/endpoints/login/steps/decide-login-completion.ts"
  const { method, subject, amr } = user;
  if (!isLoginMethodOffered(transaction, method)) return { kind: 'continue', transactionId };
  const progress = loginProgressOf(transaction);
  if (progress.subject !== undefined && progress.subject !== subject) {
    return {
      kind: 'error',
      error: 'This login method belongs to another account. Start again from the application.',
      statusCode: 403,
    };
  }

  const loginMethods = [...progress.completed, { method, amr, time: Math.floor(Date.now() / 1000) }];
  const requirement = await evaluateLoginPolicy(
    deps,
    loginPolicyInputOf(transaction, { subject, loginMethods }, request),
  );
  if (!requirement.complete) {
    await saveLoginProgress(deps.transactionStore, transactionId, transaction, {
      subject,
      completed: loginMethods,
      next: requirement.next,
    });
    return { kind: 'continue', transactionId };
  }

  await saveCompletedLogin(deps.transactionStore, transactionId, transaction, loginMethods);
  return { kind: 'complete', loginMethods };
```

2 つ目からの方式では、1 つ目と同じエンドユーザーかを確かめます。
確かめないと、盗んだ他人のパスワードと、自分のパスキーの組み合わせで、多要素認証を済ませたことになってしまいます。

判定関数が次の方式を答えたら、トランザクションに途中の状態を残し、`continue` を返します。
`/login` は、`continue` を受けてログイン画面へリダイレクトし、`next` に入った方式だけを出します。

### 途中の状態を、トランザクションに残す

```ts title="apps/hono/src/oidc-provider/login-progress.ts"
export interface LoginProgress {
  subject?: string;
  completed: readonly CompletedLoginMethod[];
  next?: readonly string[];
  states?: Readonly<Record<string, unknown>>;
}

export interface LoginTransaction extends AuthTransaction {
  loginProgress?: LoginProgress;
  loginMethods?: readonly CompletedLoginMethod[];
}
```

ログインの途中の状態を `loginProgress` に、終えたログインの方式を `loginMethods` に分けて残します。
分けたのは、途中の状態を、終えたログインと取り違えないようにするためです。
同意の画面と認可コードは、`loginMethods` だけを読みます。

置き場所は、前からあるトランザクションのストアにしました。
トランザクションは、ログインを始めたブラウザの Cookie に結び付いていて、期限が切れれば消えます。
別のストアを足す形は、自前のストアを使う OP に、必須のメソッドを増やすことになるので採りませんでした。

### セッションを作る前に聞く

```ts title="apps/hono/src/oidc-provider/endpoints/login/pipeline.ts"
  // [decide-login-completion] ログインを終えるか、次の方式を求めるかを決める — OIDC Core 1.0 §3.1.2.3
  const login = await decideLoginCompletion(deps, transactionId, transaction, user, input.request);
  if (login.kind !== 'complete') return login;

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, user.subject, login.loginMethods);
```

判定が「終えてよい」になるまで、後ろのステップへ進みません。
途中のブラウザにはセッションの Cookie が渡らないので、パスワードだけを済ませた状態で、ほかのエンドポイントを使うことはできません。

### Google ログインでも、同じステップを通す

Google から戻るエンドポイント `/login/google` のステップは、Google の ID トークンを検証し、認証したユーザーを返します。

```ts title="apps/hono/src/oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts"
    const subject = await resolveGoogleLoginSubject(login.account, accountResolver);
    return { transactionId: login.transactionId, user: { method: GOOGLE_LOGIN_ID, subject, amr: [] } };
```

このユーザーを、`/login` と同じ `decideLoginCompletion()` に渡します。

```ts title="apps/hono/src/oidc-provider/features/google-login/endpoints/login-google/pipeline.ts"
  // [decide-login-completion] ログインを終えるか、次の方式を求めるかを決める — OIDC Core 1.0 §3.1.2.3
  const login = await decideLoginCompletion(deps, transactionId, transaction, user, input.request);
  if (login.kind !== 'complete') return login;
```

判定関数には、`google` という `id` の方式として伝わります。
Google の中でどの方式を使ったかは読み取っていないので、`amr` は空にしました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [多要素認証をするかを、OP の開発者の関数に判定させる](./decide-with-function/)：上の「判定関数の型」と「方式を一つ済ませるたびに聞く」から出てきた検討です。仕様は、どの方式をいくつ求めるかを決めていません。依頼で、判定のロジックは OP の開発者が組む前提でよいと言われたので、関数に聞く案 A で実装しました。

違うエンドユーザーの方式を断ることと、途中でセッションを作らないことは、OP の振る舞いを変えますが、ケースにしていません。
どちらも、受け付けると多要素認証の意味がなくなるので、選ぶ余地がないと考えました。
選ぶ余地があると考えるなら、このページに返してください。

## 合意

人の確認はまだです。

## 経緯

- PR #345 で、記録を足し、実装した。
