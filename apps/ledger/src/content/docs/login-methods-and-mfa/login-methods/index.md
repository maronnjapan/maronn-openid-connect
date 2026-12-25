---
title: "設定したログイン方式でエンドユーザーを認証する"
description: パスワード、TOTP、パスキーのような方式を同じ型で書き、`/login` の手順が、設定された方式のフォームを出して、選ばれた方式に確かめさせるようにした実装。
status: implemented
focus: [ screen, authenticate ]
prs: [345]
---

## このページを読む目的

ログイン画面で使う方式を OP の開発者が足したり差し替えたりできるように、何をどの形で実装したかを、コードで確かめるためのページです。
方式を表す型、ログイン画面に出す方式の集め方、送られたフォームを方式に渡す手順の順に示します。
読んだ後は、方式を一つ済ませた後の処理を扱う次のページ、[ログインを終えるかを判定関数に聞き、足りない方式を続けて求める](../login-policy/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、次の点を確かめてください。

- 方式の処理（`LoginMethod`）と、フォームの見た目（`LoginMethodView`）を、別の型に分けた形でよいか。方式を足す開発者は、`loginMethods` と `loginMethodViews` の 2 つに書きます。
- 失敗を、方式ごとに分けず、トランザクションごとに合わせて数える形でよいか。どの方式でも合わせて 5 回失敗すると、認可リクエストからやり直しになります。
- ログイン画面に出していない方式のフォームが送られたら、失敗に数えず、ログイン画面に戻す形でよいか。ブラウザの「戻る」で前の画面に戻り、そこから送ったときなどに起きます。
- `login_method` の欄がないフォームを、パスワードのフォームとして扱う形でよいか。ログイン画面を自分で書いた開発者が、CLI を更新した後も、フォームを直さずに済むようにするためです。

どの方式のフォームにも CSRF の検査が要ることは、ケース [どの方式のフォームも、CSRF の検査を通ってから確かめる](./csrf-on-every-method/) に書きました。
仕様が決めているという見立てを、そのページで確かめてください。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「ログイン画面に、求める方式のフォームを出す」です。
手前で、OP は認可リクエストからトランザクションを作り、ブラウザのセッションではログイン済みと言えないことを確かめています。
この箱は、設定された方式のうち、いま使えるもののフォームを並べます。

2 つ目は「選ばれた方式で、エンドユーザーを認証する」です。
送られたフォームを、エンドユーザーが選んだ方式に渡し、誰であるかを確かめます。
確かめられなければ、失敗を数えて、ログイン画面をもう一度出します。
確かめられたら、「ログインを終えてよいか、判定関数に聞く」へ進みます。
その先は、次のページが扱います。

## 実装

Next.js の雛形（`apps/nextjs/src/app/_oidc-provider/`）にも、同じ変更を加えました。
下に引くコードのうち、Next.js で形が違うのは、フォームの部品と、見た目の型だけです。
引いたコードでは、`comments.json` の説明を指す行（`// [^ID]`）を省きました。

### 方式を表す型

前からあった `LoginMethod` は、Google ログインの機能がログイン画面にボタンを足すための型で、`id` と `describe()` だけを持っていました。
ここに、送られたフォームを確かめる `authenticate()` を足しました。

```ts title="apps/hono/src/oidc-provider/endpoints/login/login-method.ts"
export interface LoginMethodInput<TState = unknown> {
  transactionId: string;
  transaction: AuthTransaction;
  subject: string | undefined;
  challenge: string;
  state: TState | undefined;
  request: SessionRequestInput;
}

export interface LoginAttemptInput<TState = unknown> extends LoginMethodInput<TState> {
  form: Readonly<Record<string, string | undefined>>;
}

export type LoginMethodResult<TState = unknown> =
  | { kind: 'authenticated'; subject: string; amr?: readonly string[] }
  | { kind: 'failed' }
  | { kind: 'continue'; state: TState };

export interface LoginMethod<TDisplay = unknown, TState = unknown> {
  readonly id: string;
  describe(deps: ProviderDependencies, input: LoginMethodInput<TState>): Promise<TDisplay | undefined>;
  authenticate?(deps: ProviderDependencies, input: LoginAttemptInput<TState>): Promise<LoginMethodResult<TState>>;
}
```

`describe()` は、フォームを描くのに要るデータを返します。
このエンドユーザーが使えない方式は `undefined` を返し、ログイン画面に出ません。
`subject` には、前の方式で確かめたエンドユーザーが入ります。
最初の方式では `undefined` です。

`authenticate()` は、送られたフォームを確かめ、3 通りの結果を返します。
`continue` は、確認コードをメールで送る方式のように、もう一度フォームを送ってもらう必要があるときに返します。
`state` に入れた値はトランザクションに残り、次の `describe()` と `authenticate()` に渡ります。

比べて採らなかった形は、2 つあります。

- 方式が HTML を返す形。Hono は Hono の JSX で、Next.js は React で画面を描くので、同じ方式を両方で使えなくなります。そのため、方式はデータだけを返し、見た目を別の型にしました。
- 方式ごとに、専用のエンドポイントを足してもらう形。CSRF の検査、トランザクションの照合、失敗の回数の制限を、方式を書く開発者がもう一度書くことになります。Google ログインのように、外のサイトから戻ってくる方式には専用のエンドポイントが要るので、その方式では `authenticate()` を省けるようにしました。

### 使い回せない署名を作るためのチャレンジ

パスキーでは、OP が出したチャレンジに、エンドユーザーの端末が署名します。
その値を `challenge` として、どの方式にも渡すようにしました。

```ts title="apps/hono/src/oidc-provider/login-progress.ts"
export function loginChallengeOf(transaction: LoginTransaction, method: string): Promise<string> {
  const { csrfToken, failedAttempts, loginProgress, loginMethods } = transaction;
  return sha256(JSON.stringify([csrfToken, method, failedAttempts, loginProgress, loginMethods]));
}
```

トランザクションごとの乱数である `csrfToken` と、方式の `id`、失敗の回数、済ませた方式から、SHA-256 で計算します。
方式を済ませるか、失敗するたびに値が変わるので、一度使った署名は次から通りません。
ログイン画面を出すたびに乱数を作って保存する形は、採りませんでした。
画面を開くだけの GET リクエストでストアへの書き込みが増え、同じ画面を 2 つのタブで開くと、先に開いたタブの署名が通らなくなるからです。

### ログイン画面に出す方式を集める

`describe-login-screen` ステップが、設定された順に `describe()` を呼び、データを返した方式だけを画面に渡します。

```ts title="apps/hono/src/oidc-provider/endpoints/login/steps/describe-login-screen.ts"
  const loginMethods: LoginMethodDisplay[] = [];
  for (const method of deps.loginMethods) {
    if (!isLoginMethodOffered(transaction, method.id)) continue;
    const input = await loginMethodInputOf(method, transactionId, transaction, request);
    const display = await method.describe(deps, input);
    if (display !== undefined) loginMethods.push({ id: method.id, display });
  }
```

`isLoginMethodOffered()` は、判定関数が次の方式を指定しているときに、ほかの方式を除きます。

### 選ばれた方式で確かめる

`authenticate-user` ステップは、変える前は `userStore.authenticate()` を呼んでいました。
いまは、フォームが指定した方式の `authenticate()` を呼びます。

```ts title="apps/hono/src/oidc-provider/endpoints/login/steps/authenticate-user.ts"
  const id = submission.loginMethod || PASSWORD_LOGIN_ID;
  const method = deps.loginMethods.find((candidate) => candidate.id === id);
  if (method?.authenticate === undefined || !isLoginMethodOffered(transaction, id)) {
    return { kind: 'continue', transactionId };
  }
  const input = await loginMethodInputOf(method, transactionId, transaction, submission.request);
  if ((await method.describe(deps, input)) === undefined) return { kind: 'continue', transactionId };

  const result = await method.authenticate(deps, { ...input, form: submission.form });
  if (result.kind === 'authenticated') {
    return { kind: 'authenticated', method: id, subject: result.subject, amr: result.amr ?? [] };
  }
  if (result.kind === 'continue') {
    const progress = loginProgressOf(transaction);
    const states = { ...progress.states, [id]: result.state };
    await saveLoginProgress(deps.transactionStore, transactionId, transaction, { ...progress, states });
    return { kind: 'continue', transactionId };
  }
  return { kind: 'failed' };
```

`authenticate()` を呼ぶ前に、画面を出すときと同じ条件をもう一度確かめます。
方式の `id` はフォームで送られてくるので、書き換えれば、画面に出していない方式も指定できるからです。
条件に合わない方式では、`authenticate()` を呼ばずに `continue` を返し、ログイン画面に戻します。

### パスワードも、一つの方式にする

ユーザー名とパスワードの照合を、同じ型の方式として書き直しました。

```ts title="apps/hono/src/oidc-provider/endpoints/login/password-login.ts"
export function createPasswordLogin(): LoginMethod<Record<string, never>> {
  return {
    id: PASSWORD_LOGIN_ID,
    async describe() {
      return {};
    },
    authenticate(deps, { form }) {
      return authenticateWithPassword(deps, form);
    },
  };
}

export const passwordLogin = createPasswordLogin();
```

定数に直接書かずに関数で作るのは、エンドポイントから照合までを地図で辿れるようにするためです。
地図の解析は、関数の中で作ったオブジェクトを型の実装として扱い、モジュールの定数に直接書いたオブジェクトは扱いません。

`loginMethods` オプションを渡さなければ、この `passwordLogin` だけが設定されます。
渡すときに `passwordLogin` を含めなければ、パスワードのフォームは出ず、パスワードだけを送っても確かめません。

```ts title="apps/hono/src/oidc-provider/app.ts"
export function loginMethodsFor(options: Pick<OidcProviderOptions, 'loginMethods'>): readonly LoginMethod[] {
  return configuredLoginMethods([...(options.loginMethods ?? [passwordLogin]), ...loginMethodsOf(features)]);
}
```

`loginMethodsOf(features)` は、Google ログインのように、`--enable` で加えた機能の方式です。
`configuredLoginMethods()` は、同じ `id` の方式が 2 つあると例外を投げます。

### 方式のフォーム

見た目の型 `LoginMethodView` の `render()` は、`describe()` が返したデータを受け取り、フォームを返します。
開発者は、フォームの外側を `LoginMethodForm` に任せ、方式ごとの欄だけを書きます。

```tsx title="apps/hono/src/oidc-provider/endpoints/login/login-method-form.tsx"
export function LoginMethodForm(props: LoginMethodViewInput & { children?: Child }): JSX.Element {
  return (
    <form method="post" action={buildTransactionPath('/login', props.transactionId)}>
      <input type="hidden" name="transaction_id" value={props.transactionId} />
      <input type="hidden" name="csrf_token" value={props.csrfToken} />
      <input type="hidden" name="login_method" value={props.loginMethod} />
      {props.children}
    </form>
  );
}
```

`transaction_id` と `csrf_token` を書き忘れると、正しいコードを入力してもエラーの画面になります。
そこで、開発者に欄を並べてもらうのではなく、入れた状態の部品を渡すようにしました。
パスワードのフォームは、前と同じに、ログイン画面の雛形が描きます。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [どの方式のフォームも、CSRF の検査を通ってから確かめる](./csrf-on-every-method/)：上の「選ばれた方式で確かめる」を、`/login` の手順のどこに置くかから出てきた検討です。仕様がログインの画面に CSRF の対策を求めているので、選ぶ余地はないと見立てました。どの方式のフォームも `/login` で受け、検査の後で方式に渡しています。

型の分け方、チャレンジの計算のしかた、フォームの部品は、仕様が定める振る舞いに関わらないので、ケースにしていません。
理由は、上の「実装」に書きました。

## 合意

人の確認はまだです。

## 経緯

- PR #345 で、記録を足し、実装した。
