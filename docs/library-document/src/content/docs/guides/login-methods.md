---
title: ログイン方式と多要素認証
description: パスワードのほかに TOTP やパスキーなどのログイン方式を加える手順と、多要素認証にするかどうかを自分の関数で決める方法をまとめます。
---

生成された OP は、パスワードでログインします。
TOTP、パスキー、メールで送るコードのような方式を使うときは、方式ごとに認証の処理と画面を書いて、OP に渡します。
多要素認証（MFA）にするかどうかも、自分で書いた関数で決めます。

## まず覚えること

1. 使うログイン方式は、`loginMethods` に並べます。渡さなければ、パスワードだけです。
2. 一つの方式は、認証の処理（`LoginMethod`）と画面（`LoginMethodView`）の組です。
3. 次の方式を求めるかどうかは、`loginPolicy` に渡した関数が決めます。渡さなければ、どれか一つの方式でログインが終わります。
4. ID トークンの `acr`（認証の強さ）と `amr`（認証の方法）の値は、`acrResolver` に渡した関数が決めます。使った方式は、この関数の引数に届きます。

初めて使うときは、「[ログインの流れ](#ログインの流れ)」と「[例：TOTP を 2 つ目の方式にする](#例totp-を-2-つ目の方式にする)」を順に読んでください。
ほかの節は、必要になったときに開いてください。

## ログインの流れ

1. `/login` に、いま使える方式のフォームが並びます。
2. ユーザーが一つのフォームを送ると、その方式の `authenticate()` が動きます。
3. ユーザーを確かめられると、OP が `loginPolicy` を呼びます。
4. `loginPolicy` が `{ next: ['totp'] }` を返すと、`/login` に TOTP のフォームだけが出て、手順 2 に戻ります。
5. `loginPolicy` が `{ complete: true }` を返すと、OP がセッションを作り、同意画面に進みます。

手順 5 までは、セッションも認可コードも作られません。

## 例：TOTP を 2 つ目の方式にする

パスワードの後に、認証アプリを登録したユーザーにだけ、アプリのコードを求めます。
例は Hono のコードで、Express と Fastify でもそのまま使えます。
Next.js で変わる点は、「[Next.js で書く](#nextjs-で書く)」にあります。

1. TOTP を計算するパッケージを入れます。

   ```bash
   pnpm add otpauth
   ```

2. ユーザーごとの秘密鍵を読み書きする関数を、自分のデータベースに合わせて書きます。

   | 関数 | すること |
   |---|---|
   | `findTotpSecret(subject)` | ユーザーの秘密鍵を Base32 で返す。認証アプリを登録していなければ `undefined` を返す |
   | `consumeTotpCounter(subject, counter)` | `counter` が前に使った値より大きければ、保存して `true` を返す。それ以外は `false` を返す |

3. 認証の処理と画面を書きます。

   ```tsx
   // login-methods/totp.tsx
   /** @jsxImportSource hono/jsx */
   import { Secret, TOTP } from 'otpauth';
   import { consumeTotpCounter, findTotpSecret } from '../credentials.js';
   import type { LoginMethod } from '../oidc-provider/endpoints/login/login-method.js';
   import { LoginMethodForm } from '../oidc-provider/endpoints/login/login-method-form.js';
   import type { LoginMethodView } from '../oidc-provider/endpoints/login/login-method-view.js';

   export const totpLogin: LoginMethod = {
     id: 'totp',

     async describe(_deps, { subject }) {
       // 前の方式で確かめたユーザーが認証アプリを登録しているときだけ、フォームを出す。
       if (subject === undefined || (await findTotpSecret(subject)) === undefined) return undefined;
       return {};
     },

     async authenticate(_deps, { subject = '', form }) {
       const secret = await findTotpSecret(subject);
       if (secret === undefined) return { kind: 'failed' };

       const totp = new TOTP({ secret: Secret.fromBase32(secret) });
       const delta = totp.validate({ token: form.code ?? '', window: 1 });
       // 同じコードは一度しか受け付けない（RFC 6238 §5.2）。
       if (delta === null || !(await consumeTotpCounter(subject, totp.counter() + delta))) return { kind: 'failed' };

       return { kind: 'authenticated', subject, amr: ['otp'] };
     },
   };

   export const totpLoginView: LoginMethodView = {
     id: 'totp',
     render: (_views, _display, input) => (
       <LoginMethodForm {...input}>
         <label for="code">認証アプリのコード</label>
         <input type="text" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required />
         <button type="submit">確認する</button>
       </LoginMethodForm>
     ),
   };
   ```

4. 次の方式を求めるかどうかを決める関数を書きます。

   ```ts
   // login-policy.ts
   import { findTotpSecret } from './credentials.js';
   import type { LoginPolicy } from './oidc-provider/login-policy.js';

   export const loginPolicy: LoginPolicy = async ({ subject, completed }) => {
     if (completed.some(({ method }) => method === 'totp')) return { complete: true };
     // 認証アプリを登録しているユーザーにだけ、2 つ目の方式を求める。
     return (await findTotpSecret(subject)) === undefined ? { complete: true } : { next: ['totp'] };
   };
   ```

5. `applyOidc` に渡します。

   ```ts
   import { passwordLogin } from './oidc-provider/endpoints/login/password-login.js';

   applyOidc(app, {
     // ...
     loginMethods: [passwordLogin, totpLogin],
     loginMethodViews: [totpLoginView],
     loginPolicy,
   });
   ```

6. 前のバージョンで作った SQL のデータベースを使っているなら、「[SQL のデータベースに列を足す](#sql-のデータベースに列を足す)」の文を 1 回実行します。

書くときの決まりは次のとおりです。

- `describe()` が `undefined` を返した方式は、画面に出ません。フォームを直接送られても受け付けません。
- `consumeTotpCounter()` は、比較と保存を SQL の 1 文にまとめて書きます。読んだ後に別の文で保存すると、同時に届いた同じコードを 2 つとも受け付けることがあります。
- パスワードの画面は `/login` が用意しているので、`passwordLogin` には `LoginMethodView` を書きません。

## 例：パスキー

パスキーは、最初の方式としても、2 つ目の方式としても使えます。

1. 署名を検証するパッケージを入れます。

   ```bash
   pnpm add @simplewebauthn/server
   ```

2. 登録済みのパスキーを読み書きする関数を書きます。

   | 関数 | すること |
   |---|---|
   | `findPasskey(id)` | パスキーの `id`、`publicKey`、`counter` と、持ち主の `subject` を返す |
   | `listPasskeys(subject)` | ユーザーのパスキーの `id` を並べて返す |
   | `savePasskeyCounter(id, counter)` | 署名の回数を保存する |

3. 認証の処理と画面を書きます。

   ```tsx
   // login-methods/passkey.tsx
   /** @jsxImportSource hono/jsx */
   import {
     generateAuthenticationOptions,
     verifyAuthenticationResponse,
     type AuthenticationResponseJSON,
     type PublicKeyCredentialRequestOptionsJSON,
   } from '@simplewebauthn/server';
   import { isoBase64URL } from '@simplewebauthn/server/helpers';
   import { raw } from 'hono/html';
   import { findPasskey, listPasskeys, savePasskeyCounter } from '../credentials.js';
   import type { LoginMethod } from '../oidc-provider/endpoints/login/login-method.js';
   import { LoginMethodForm } from '../oidc-provider/endpoints/login/login-method-form.js';
   import type { LoginMethodView } from '../oidc-provider/endpoints/login/login-method-view.js';

   export const passkeyLogin: LoginMethod<PublicKeyCredentialRequestOptionsJSON> = {
     id: 'passkey',

     async describe({ config }, { subject, challenge }) {
       // 最初の方式なら、ブラウザが候補を出す。2 つ目からは、そのユーザーのパスキーに限る。
       const allowCredentials = subject === undefined ? undefined : await listPasskeys(subject);
       if (allowCredentials?.length === 0) return undefined;
       return generateAuthenticationOptions({
         rpID: new URL(config.issuer).hostname,
         challenge: isoBase64URL.toBuffer(challenge),
         userVerification: 'required',
         ...(allowCredentials && { allowCredentials }),
       });
     },

     async authenticate({ config }, { challenge, form }) {
       if (!form.credential) return { kind: 'failed' };
       const response = JSON.parse(form.credential) as AuthenticationResponseJSON;
       const passkey = await findPasskey(response.id);
       if (passkey === undefined) return { kind: 'failed' };

       const { origin, hostname } = new URL(config.issuer);
       const verification = await verifyAuthenticationResponse({
         response,
         expectedChallenge: challenge,
         expectedOrigin: origin,
         expectedRPID: hostname,
         credential: passkey,
       }).catch(() => undefined);
       if (!verification?.verified) return { kind: 'failed' };

       await savePasskeyCounter(passkey.id, verification.authenticationInfo.newCounter);
       return { kind: 'authenticated', subject: passkey.subject, amr: ['swk', 'user'] };
     },
   };

   const signInScript = `
   const form = document.currentScript.closest('form');
   form.addEventListener('submit', async (event) => {
     event.preventDefault();
     const { credential } = form.elements;
     const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(JSON.parse(credential.dataset.options));
     credential.value = JSON.stringify(await navigator.credentials.get({ publicKey }));
     form.submit();
   });
   `;

   export const passkeyLoginView: LoginMethodView<PublicKeyCredentialRequestOptionsJSON> = {
     id: 'passkey',
     render: (_views, options, input) => (
       <LoginMethodForm {...input}>
         <input type="hidden" name="credential" data-options={JSON.stringify(options)} />
         <button type="submit">パスキーでログイン</button>
         <script>{raw(signInScript)}</script>
       </LoginMethodForm>
     ),
   };
   ```

4. `loginMethods` に `passkeyLogin` を、`loginMethodViews` に `passkeyLoginView` を加えます。

パスキーに固有の点は次のとおりです。

- チャレンジには、OP が渡す `challenge` を使います。認証に失敗したときと、方式を済ませたときに変わるので、一度使った応答はもう受け付けません。自分で作って保存する必要はありません。
- ブラウザが `PublicKeyCredential.parseRequestOptionsFromJSON()` に対応していないと、ボタンを押しても進みません。対応していないブラウザも使うなら、「[Next.js で書く](#nextjs-で書く)」の例のように `@simplewebauthn/browser` を使います。
- ユーザーが認証を取り消すと、同じ画面に残ります。もう一度ボタンを押せます。
- `amr` の `swk` はソフトウェアで守られた鍵を持っていること、`user` はユーザーがその場で操作したことを表します（RFC 8176 §2）。

## 例：メールで送るコード

コードを送ってから入力してもらう方式では、画面を 2 回出します。
1 回目のフォームで `{ kind: 'continue', state }` を返すと、OP が `state` を保存し、`/login` を出し直します。
2 回目は、保存した `state` が `describe()` と `authenticate()` に届きます。

```tsx
interface SentCode {
  email: string;
  code: string;
}

export const emailCodeLogin: LoginMethod<{ sentTo: string | undefined }, SentCode> = {
  id: 'email-code',

  async describe(_deps, { state }) {
    return { sentTo: state?.email };
  },

  async authenticate(_deps, { state, form }) {
    // 1 回目の送信：宛先を受け取り、コードを送る。
    if (form.email !== undefined) {
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      await sendLoginCode(form.email, code);
      return { kind: 'continue', state: { email: form.email, code } };
    }
    // 2 回目の送信：コードを照合する。
    if (state === undefined || form.code !== state.code) return { kind: 'failed' };
    const subject = await findSubjectByEmail(state.email);
    return subject === undefined ? { kind: 'failed' } : { kind: 'authenticated', subject, amr: ['otp'] };
  },
};

export const emailCodeLoginView: LoginMethodView<{ sentTo: string | undefined }> = {
  id: 'email-code',
  render: (_views, { sentTo }, input) => (
    <LoginMethodForm {...input}>
      {sentTo === undefined ? (
        <input type="email" name="email" aria-label="メールアドレス" required />
      ) : (
        <input type="text" name="code" aria-label={`${sentTo} に送ったコード`} inputmode="numeric" required />
      )}
      <button type="submit">{sentTo === undefined ? 'コードを送る' : 'コードを確認する'}</button>
    </LoginMethodForm>
  ),
};
```

- `randomInt` は `node:crypto` の関数です。`sendLoginCode()` と `findSubjectByEmail()` は、自分のデータベースとメールの送り方に合わせて書きます。
- メールや SMS は、`describe()` の中で送りません。`describe()` は、画面を出すときとフォームを受け取ったときの両方で動くので、そのたびに届いてしまいます。
- `sendLoginCode()` は、登録の無いアドレスには何も送らないように書きます。画面はどちらのアドレスでも同じなので、登録の有無は画面からは分かりません。
- `state` には、JSON にできる値だけを入れます。

## 認証アプリやパスキーの登録

登録の画面は、生成されるコードには入っていません。
アカウントの設定画面などに、自分で用意します。

ログインの途中で登録してもらうときは、登録を一つのログイン方式として書けます。

1. 1 回目のフォームで秘密鍵を作り、`{ kind: 'continue', state: { secret } }` を返します。
2. 2 回目のフォームで、画面に出した秘密鍵のコードを確かめ、秘密鍵を保存して `authenticated` を返します。
3. `loginPolicy` は、まだ登録していないユーザーにだけ、この方式を `next` で求めます。

この作り方では、登録していないユーザーのパスワードを盗んだ人が、先に登録できます。
避けたいときは、登録の前にメールのコードなど別の方式も求めます。

## 次の方式を求める条件

`loginPolicy` は、済ませた方式とリクエストの内容を受け取り、ログインを終えるか、次の方式を求めるかを返します。
次の例では、クライアント `payments` へのログインか、`acr_values` で強い認証を求められたときに、2 つ目の方式を求めます。

```ts
export const loginPolicy: LoginPolicy = async ({ subject, completed, clientId, requestedAcrValues }) => {
  const used = completed.map(({ method }) => method);
  const isStrong = used.includes('totp') || used.includes('passkey');
  const needsStrong = clientId === 'payments' || requestedAcrValues?.split(' ')[0] === 'urn:example:mfa';
  if (isStrong || !needsStrong) return { complete: true };
  return { next: (await findTotpSecret(subject)) === undefined ? ['passkey'] : ['totp', 'passkey'] };
};
```

| 受け取る値 | 中身 |
|---|---|
| `subject` | ログインしているユーザー |
| `completed` | 済ませた方式の一覧。`method`、`amr`、`time` を持つ。`time` は済ませた時刻で、単位は秒 |
| `clientId`、`scopes` | 認可リクエストのクライアントとスコープ |
| `requestedAcrValues` | クライアントが求めた `acr`。空白で区切り、優先する順に並ぶ |
| `request` | ブラウザが送った Cookie（`cookie`） |

- `next` に二つ以上を入れると、ユーザーがどれか一つを選びます。
- `next` には、そのユーザーが使える方式を入れます。使える方式が一つも無いと、画面には `No login method is available.` と出て、先に進めません。
- `completed` の `time` を見ると、「TOTP を使ってから 12 時間たったら、もう一度求める」という条件も書けます。
- 2 つ目の方式で、前の方式と違うユーザーを確かめたときは、OP が 403 で断ります。
- IP アドレスのように、Cookie のほかの値も使うときは、`session.ts` の `SessionRequestInput` に項目を足し、`customSessionRequestInputOf` で値を入れます。
- Google から戻った直後の呼び出しでは、`request` に `SameSite=Lax` の Cookie が入りません。ほかのサイトからの POST には、ブラウザがこの Cookie を付けないからです。

OP が `loginPolicy` を呼ぶのは、次の三つのときです。

- `/login` で、方式を一つ済ませたとき
- ログイン済みのブラウザが `/authorize` に来たとき
- `/device` と `/ciba` の画面で、承認する前

## ログイン済みのブラウザ

`loginPolicy` を渡すと、済ませた方式がセッションに記録されます。
ログイン済みのブラウザが別のクライアントから来たときは、その記録を `loginPolicy` に渡して、足りない方式だけを求めます。

- 足りない方式があり、リクエストが `prompt=none` のときは、画面を出さずに `login_required` を返します。
- `prompt=login` のとき、`max_age` を過ぎたときは、最初の方式からやり直します。
- `loginPolicy` を渡す前に作られたセッションには記録が無いので、最初の方式からやり直します。
- 足りない方式を済ませると、セッションは新しくなります。[Back-Channel Logout](../backchannel-logout/) や [Front-Channel Logout](../frontchannel-logout/) を使う OP では、前のセッションでログインしたクライアントに、ログアウトを知らせません。
- `sessionResolver` を自分で書いているなら、返す値に `loginMethods` を加えます。加えないと、ログイン済みのブラウザにも、毎回最初からログインを求めます。

## SQL のデータベースに列を足す

`loginPolicy` を使うと、`browser_sessions` テーブルの `login_methods` 列に、済ませた方式が保存されます。
前のバージョンで作ったデータベースにはこの列が無いので、`loginPolicy` を渡す前に、次の文を 1 回実行します。

```sql
ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;
```

- 列が無いまま `loginPolicy` を渡すと、セッションを保存できず、ログインがエラーで終わります。
- `loginPolicy` を渡さない OP では、列が無くても動きます。
- `--db kv` とメモリのデータベースでは、何もしなくてかまいません。

## ID トークンの acr と amr

ID トークンに `acr` と `amr` を入れるかどうかと、入れる値は、`acrResolver` が決めます。
使った方式の `amr` が、引数の `amr` に届きます。

```ts
applyOidc(app, {
  // ...
  loginPolicy,
  acrResolver: async ({ amr }) => {
    if (amr === undefined) return undefined;
    const isStrong = amr.includes('otp') || amr.includes('swk');
    return { acr: isStrong ? 'urn:example:mfa' : 'urn:example:pwd', amr };
  },
});
```

- パスワードと TOTP を使ったログインでは、`amr` は `['pwd', 'otp']` です。
- `mfa` は自動では入りません。クライアントに伝えたいときは、`acrResolver` で加えます。
- Google ログインだけなら、`amr` は `[]` です。Google がどう認証したかは、OP には分からないからです。
- 使った方式が分からないときは、`amr` は `undefined` です。`loginPolicy` を渡していない OP がログイン済みのセッションを使ったときと、デバイスフローと CIBA のトークンを発行するときが、これに当たります。
- リフレッシュトークンで ID トークンを発行し直すときは、`acrResolver` を呼ばず、最初の `acr` と `amr` を使います。

## /device と /ciba の画面

デバイスフローと CIBA の画面でログインに使えるのは、パスワードだけです。
承認の前に `loginPolicy` を呼び、足りない方式があれば 403 で断ります。

断られたユーザーは、先にアプリからすべての方式でログインし、同じブラウザで画面を開き直すと承認できます。
`loginMethods` に `passwordLogin` を入れていない OP でも、ログイン済みのブラウザなら承認できます。

## パスワードの照合を変える

照合の処理を変えるときは、`storage` の `userStore.authenticate()` を書き換えます。
`/login`、`/device`、`/ciba` の画面は、どれもこの関数で照合します。
`passwordLogin` だけを書き換えても、`/device` と `/ciba` の画面には反映されません。

パスワードを使わないときは、`loginMethods` に `passwordLogin` を入れません。
たとえば `loginMethods: [passkeyLogin]` にすると、`/login` からパスワードの欄が消えます。

## 画面を差し替えている場合

`views.loginPage` を自分で書いているときは、次の二つを受け取って表示します。

- `offersPassword`：`false` なら、パスワードのフォームを出しません。
- `loginMethods`：ほかの方式の画面が、並べる順に入っています。

パスワードのフォームには、`transaction_id` と `csrf_token` の hidden 項目が必要です。
値は、`loginPage` が受け取る `transactionId` と `csrfToken` です。

Next.js では、`_oidc-provider/endpoints/login/pages.tsx` を書き換えます。

## Next.js で書く

認証の処理と `loginPolicy` は、Hono の例と同じです。変わるのは次の点です。

- `import` のパスは `../app/_oidc-provider/endpoints/login/login-method` のように書き、`.js` を付けません。
- 画面は React のコンポーネントです。`/** @jsxImportSource hono/jsx */` を消し、`for`、`inputmode`、`autocomplete` を `htmlFor`、`inputMode`、`autoComplete` に変えます。
- `render()` の引数は `(display, input)` の二つです。
- `applyOidc` の代わりに、`_oidc-provider/provider.ts` の `options` に `loginMethods`、`loginMethodViews`、`loginPolicy` を書きます。
- `tsconfig.json` で `"strict": true` にします。`false` のままだと、生成されたコードが型エラーになります。

ブラウザで動く処理は、クライアントコンポーネントに書きます。
パスキーなら、`@simplewebauthn/browser` を入れて、次のボタンを `LoginMethodForm` の中に置きます。

```tsx
// login-methods/passkey-button.tsx
'use client';

import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { MouseEvent } from 'react';

export function PasskeyButton({ options }: { options: PublicKeyCredentialRequestOptionsJSON }) {
  async function signIn({ currentTarget: { form } }: MouseEvent<HTMLButtonElement>) {
    const credential = await startAuthentication({ optionsJSON: options });
    (form?.elements.namedItem('credential') as HTMLInputElement).value = JSON.stringify(credential);
    form?.submit();
  }

  return (
    <>
      <input type="hidden" name="credential" />
      <button type="button" onClick={signIn}>
        パスキーでログイン
      </button>
    </>
  );
}
```

```tsx
// login-methods/passkey.tsx の画面
export const passkeyLoginView: LoginMethodView<PublicKeyCredentialRequestOptionsJSON> = {
  id: 'passkey',
  render: (options, input) => (
    <LoginMethodForm {...input}>
      <PasskeyButton options={options} />
    </LoginMethodForm>
  ),
};
```

## 外部のサイトへ移動して戻る方式

別の IdP のように、外部のサイトで認証して戻ってくる方式では、戻り先のエンドポイントを自分で作ります。
`--enable google-login` で生成される `features/google-login/` が、その例です。

- `LoginMethod` には `authenticate` を書きません。画面には、外部のサイトへ進むボタンを出します。
- 戻り先のエンドポイントでユーザーを確かめ、`decideLoginCompletion()` を呼びます。
- 結果の `kind` が `complete` なら、セッションを作り、同意画面に進めます。呼ぶ関数と順番は、`features/google-login/endpoints/login-google/pipeline.ts` にあります。
- 自分で作ったディレクトリは、`features/enabled.ts` に並べます。

Google ログインの方式の `id` は `google` です。`loginMethods` に書かなくても加わり、`loginPolicy` の `completed` と `next` で使えます。

## ログインを断る

停止したユーザーのように、認証できてもログインさせたくないときは、`steps.config.ts` の `/login` の `authenticate-user` に関数を書きます。
書き方は、「[ステップの後に関数を差し込む](../customize/#ステップの後に関数を差し込む)」にあります。

- 関数は、方式を一つ済ませるたびに動きます。`loginMethod` で、どの方式かが分かります。
- 応答を返す関数は、`{ run, canRespond: true }` の形で書きます。

## 自分で用意する制限

- 失敗できる回数は、1 回のログインにつき 5 回で、すべての方式で合わせて数えます。ログインを最初からやり直すと数え直すので、ユーザーごとの上限は `authenticate()` の中で数えます。
- `continue` は、失敗に数えません。メールや SMS を送る回数の上限は、送る関数の中で数えます。

## 関数が受け取る値と返す値

`describe()` は、画面に渡す値を返します。`undefined` を返すと、その方式は使えないものとして扱われます。
`authenticate()` は、次のどれかを返します。

| 返す値 | 起きること |
|---|---|
| `{ kind: 'authenticated', subject, amr }` | その方式を済ませたことになり、`loginPolicy` が呼ばれる |
| `{ kind: 'failed' }` | 失敗を 1 回数え、残りの回数を添えて画面を出し直す |
| `{ kind: 'continue', state }` | `state` を保存し、画面を出し直す |

二つの関数は、1 つ目の引数で OP の設定とストアを、2 つ目の引数で次の値を受け取ります。

| 値 | 中身 |
|---|---|
| `subject` | 前の方式で確かめたユーザー。最初の方式では `undefined` |
| `challenge` | 認証に失敗したときと、方式を済ませたときに変わる値。推測できず、base64url で書かれている |
| `state` | 同じ方式が前に `continue` で返した値 |
| `transaction`、`transactionId` | 認可リクエストの内容と、このログインの ID |
| `request` | ブラウザが送った Cookie（`cookie`） |
| `form` | フォームの値。`authenticate()` だけが受け取る |

## うまく動かないとき

| 症状 | 直し方 |
|---|---|
| `The login method "totp" has no view.` というエラーになる | `loginMethodViews` に、同じ `id` の画面を加える |
| `loginPolicy asked for login methods that are not configured` というエラーになる | `next` に書いた `id` の方式を、`loginMethods` に加える |
| 画面に `No login method is available.` と出る | `loginPolicy` の `next` に、そのユーザーが登録した方式だけを入れる |
| 403 で `This login method belongs to another account.` と出る | 最初の方式と同じユーザーの方式でログインし直す |
| 403 で `Sign in from an application with every login method` と出る | アプリからすべての方式でログインしてから、`/device` か `/ciba` を開き直す |
| パスキーのボタンを押しても何も起きない | `issuer` を HTTPS か `http://localhost` にする。ほかの HTTP のページでは、ブラウザがパスキーを使わせない |
| ログイン済みなのに、毎回ログインを求められる | `sessionResolver` を書いているなら、`loginMethods` も返す |

## 参照する仕様

- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)：認可リクエストの `acr_values`、`max_age`、`prompt` と、ID トークンの `acr`、`amr`
- [RFC 8176](https://www.rfc-editor.org/rfc/rfc8176)：`amr` の値
- [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)：TOTP
- [Web Authentication](https://www.w3.org/TR/webauthn-3/)：パスキー
