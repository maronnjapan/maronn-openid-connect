---
title: "ログイン済みのブラウザでも、判定関数に聞く"
description: 済ませた方式をブラウザのセッションに残し、次の認可リクエストでそのセッションを使い回す前に判定関数に聞いて、足りない方式だけを求めるようにした実装。
status: implemented
focus: [ session, establish ]
prs: [345]
---

## このページを読む目的

ログイン済みのブラウザから来た認可リクエストで、多要素認証の判定をどう行うかを、コードで確かめるためのページです。
方式をセッションに残すところ、残した方式で判定するところ、`prompt=none` のとき、データベースの列の順に示します。
読んだ後は、同じ記録から ID Token の `amr` を作る次のページ、[使った方式の amr を acrResolver に渡す](../acr-and-amr/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、次の点を確かめてください。

- 足りない方式を済ませた後に、新しいセッションを作り、認証の時刻（`auth_time`）もそのときの時刻にする形でよいか。前のセッションに記録した、ログインしたクライアントの一覧は引き継ぎません。そのため、`backchannel-logout` か `frontchannel-logout` を有効にした OP では、前のセッションでログインしたクライアントに、ログアウトを知らせません。`max_age` を超えてログインし直したときと同じ動きです。
- 自前の `sessionResolver` を渡している OP が判定関数を使うときは、返すセッションに `loginMethods` を含めてもらう形でよいか。含めなければ、認可リクエストのたびに最初の方式からログインすることになります。

3 つのケースのうち 2 つは、2026-12-25 に会話で問い 1 と 2 として尋ね、人が選んだ案 A のとおりに実装しました。
残りの 1 つは、仕様どおりと見立てて実装しました。
それぞれのページで、実装した形を確かめてください。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「ブラウザのセッションを作る」です。
手前で、判定関数が「終えてよい」と答えています。
この箱で、済ませた方式もセッションに残すようにしました。

2 つ目は「ブラウザのセッションでログイン済みと言えるか」です。
次の認可リクエストが来ると、OP は、残した方式を判定関数に渡します。
足りていれば同意へ進み、足りなければログイン画面へ進みます。
ログイン画面から先は、前の 2 つのページで示した手順と同じです。

## 実装

Next.js の雛形の同じファイルにも、同じ変更を加えました。
引いたコードでは、`comments.json` の説明を指す行（`// [^ID]`）を省きました。

### 済ませた方式を、セッションに残す

```ts title="apps/hono/src/oidc-provider/endpoints/login/steps/establish-session.ts"
  const browserSessionStore = deps.browserSessionStore;
  const authTime = Math.floor(Date.now() / 1000);
  const sessionId = await generateRandomString(32);
  const record = deps.loginPolicy === undefined ? {} : { loginMethods };
  await browserSessionStore.set(sessionId, { subject, authTime, ...record });
  return { sessionId, authTime };
```

残すのは、判定関数を渡した OP だけです。
渡していない OP はデータベースに列を足さずに済むと、問い 2 で合意したからです。

### セッションを使い回す前に、判定関数に聞く

認可エンドポイントの `reuse-session` ステップは、セッションが `max_age` に収まり、`id_token_hint` のエンドユーザーと合うことを確かめてから、使い回していました。
その 2 つを確かめた後に、判定関数に聞く処理を足しました。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.ts"
  const { subject, authTime, sessionId, loginMethods } = existingSession;
  const requirement = await evaluateLoginPolicy(
    deps,
    loginPolicyInputOf(transaction, existingSession, sessionRequest),
  );
  if (!requirement.complete) {
    if (loginMethods !== undefined && requirement.next !== undefined) {
      const stored = await getAuthTransaction(transactionId, deps.transactionStore);
      await saveLoginProgress(deps.transactionStore, transactionId, stored, {
        subject,
        completed: loginMethods,
        next: requirement.next,
      });
    }
    return undefined;
  }
```

足りないときは、済ませた方式と次の方式を、トランザクションに書きます。
前のページの `loginProgress` と同じ場所なので、`/login` は、方式を一つ済ませた直後と同じ状態から始まります。
`/login` に、ログイン済みのブラウザのための手順は足していません。

方式の記録がないセッションでは、`evaluateLoginPolicy()` が判定関数を呼ばずに「足りない」を返します。
このときはトランザクションに何も書かないので、最初の方式から始まります。

### prompt=none では、login_required を返す

`prompt=none` の認可リクエストでは、画面を出せません。
`authenticate-silently` ステップで判定関数に聞き、足りなければエラーをクライアントに返します。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/authenticate-silently.ts"
    const requirement = await evaluateLoginPolicy(deps, loginPolicyInputOf(transaction, session, sessionRequest));
    if (!requirement.complete) {
      return errorResponse('login_required', 'The session lacks a login method that this request requires');
    }
```

### データベースに、列を一つ足す

```diff lang="sql" title="apps/hono/src/oidc-provider/db/sql/schema.sql"
 CREATE TABLE IF NOT EXISTS browser_sessions (
-  session_id TEXT PRIMARY KEY,
-  subject    TEXT NOT NULL,
-  auth_time  BIGINT NOT NULL
+  session_id    TEXT PRIMARY KEY,
+  subject       TEXT NOT NULL,
+  auth_time     BIGINT NOT NULL,
+  login_methods TEXT
 );
```

方式の一覧は、JSON の文字列で書きます。
読み書きは、列がまだないデータベースでも動くように分けました。

```ts title="apps/hono/src/oidc-provider/db/sql/stores.ts"
      if (info.loginMethods !== undefined) {
        await db.run({
          sql:
            'INSERT INTO browser_sessions (session_id, subject, auth_time, login_methods) VALUES (?, ?, ?, ?) ' +
            'ON CONFLICT (session_id) DO UPDATE SET subject = excluded.subject, auth_time = excluded.auth_time, ' +
            'login_methods = excluded.login_methods',
          params: [sessionId, info.subject, info.authTime, JSON.stringify(info.loginMethods)],
        });
        return;
      }
```

記録を付けないセッションを書くときは、`login_methods` の列を SQL で指定しません。
読むときは `SELECT *` で行の全体を取り、列がなければ、記録のないセッションとして扱います。
KV とメモリのストアでは、セッションのレコードに、省略できるメンバーを一つ足しました。

## 検討事項

この方針の下にあるケースは 3 つです。
1 つ目が足りないときの動き、2 つ目がその判定に使う記録の置き場所、3 つ目が画面を出せないときの動きです。

1. [ログイン済みのブラウザには、足りない方式だけを求める](./ask-only-missing-methods/)：上の「セッションを使い回す前に、判定関数に聞く」で、足りないときに次に何をするかから出てきた検討です。仕様は、認証済みでなければ認証を求めるとだけ定めています。問い 1 で、足りない方式だけを求める案 A を人が選びました。
2. [済ませた方式を、ブラウザのセッションの列に残す](./session-record-place/)：上の「データベースに、列を一つ足す」から出てきた検討です。1 つ目のケースの判定には、済ませた方式の記録が要ります。記録の置き場所で、動いている OP に要る作業が変わるので、問い 2 として尋ね、列を一つ足す案 A を人が選びました。
3. [prompt=none で方式が足りないときは、login_required を返す](./prompt-none-with-missing-method/)：上の「prompt=none では、login_required を返す」から出てきた検討です。1 つ目のケースと違い、画面を出して方式を求めることができません。仕様がエラーを返すように定めているので、選ぶ余地はないと見立てました。

## 合意

人の確認はまだです。

## 経緯

- PR #345 で、記録を足し、実装した。
