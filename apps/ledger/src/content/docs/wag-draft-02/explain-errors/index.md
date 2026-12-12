---
title: "失敗の説明に、誰が対処すべきかを書く"
description: WAG の検証が失敗したときに、エラーコードと対処すべき側を持つ WagDraft02Error から、対処すべき側で始まる error_description と、設定した error_uri の OAuth のエラーレスポンスを返す実装。
status: implemented
focus: [error]
prs: [304]
---

## このページを読む目的

[方針 1](../token-endpoint-blocks/) から [方針 4](../issue-access-token/) のどこかで検証が失敗したときに、トークンエンドポイントが何を返すかを読むページです。
失敗の説明に誰が対処すべきかを書く仕組みを、experimental のエラーの型と、引き換えの関数がそれをエラーレスポンスにするコードで示します。

## 判断してほしいこと

- 対処すべき側を、エラーの型（`WagDraft02Error`）の値として持たせ、`error_description` をその型が組み立てる形でよいか。
- `error_uri` に入れるリンクを、設定の `errorUris` で、対処すべき側ごとに持つ形でよいか。既定では入れていません。

説明を書き分けるかどうかの判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の「400 のエラーを返す」を扱います。
この箱へは、`typ` の分かれ道、登録の照合、署名、クレーム、方針の照らし合わせの、どこからでも進みます。
クライアントの資格情報が正しくないときの 401 の `invalid_client` は、この箱ではなく、「クライアントを認証する」が返します。

## 実装

### エラーの型に、対処すべき側を持たせる

experimental の検証の関数は、どれも失敗を `WagDraft02Error` で投げます。

```ts title="packages/experimental/src/wag-draft-02/errors.ts（抜粋）"
export type WagDraft02ErrorActor = 'administrator' | 'platform';

/** `error_description` の先頭に書く、対処すべき側の文（draft-02 §7）。 */
const ACTOR_PREFIX: Record<WagDraft02ErrorActor, string> = {
  administrator: 'An administrator of the authorization server must act',
  platform: 'The platform must act',
};

export class WagDraft02Error extends Error {
  readonly code: WagDraft02ErrorCode;
  readonly actor: WagDraft02ErrorActor;
  /** 対処すべき側の文で始まる `error_description`。 */
  readonly errorDescription: string;

  constructor(code: WagDraft02ErrorCode, actor: WagDraft02ErrorActor, reason: string) {
    // RFC 6749 §5.2: error_description は安全な文字集合に限定する。
    const sanitized = sanitizeErrorDescription(`${ACTOR_PREFIX[actor]}: ${reason}`);
    super(sanitized);
    this.name = 'WagDraft02Error';
    this.code = code;
    this.actor = actor;
    this.errorDescription = sanitized;
  }

  /** 本エラーは常に 400（401 は生成コードのクライアント認証が返す）。 */
  get statusCode(): 400 {
    return 400;
  }
}
```

エラーコード（`code`）は、`invalid_request`、`invalid_grant`、`invalid_scope`、`invalid_target` のどれかです。
対処すべき側（`actor`）は、認可サーバーの管理者（`administrator`）か、プラットフォーム（`platform`）です。
この二つの側と、どちらに当たるかの分け方は、WAG のエラーレスポンスを定める draft-02 §7 の最初の文にあります。

> When a token request fails, the Authorization Server SHOULD indicate
> in error_description ([RFC6749], Section 5.2) who must act: an
> administrator of the Authorization Server, if the Workload Identity
> Provider is not trusted or the Agent holds no permission for the
> request; or the Platform, if the assertion is invalid.
>
> — WAG draft-02 §7

どちらにするかは、エラーを投げる関数が、この分け方で決めます。
一致する登録がないとき（方針 2）と、方針が許可していないリソースやスコープを求められたとき（方針 3）は管理者、アサーションやリクエストが正しくないときはプラットフォームです。

`error_description` に使える文字は、OAuth のエラーレスポンスを定める RFC 6749 §5.2 が限っています。

> Values for the "error_description" parameter MUST NOT include
> characters outside the set %x20-21 / %x23-5B / %x5D-7E.
>
> — RFC 6749 §5.2

`error_description` は、対処すべき側の文で始め、core の `sanitizeErrorDescription()` で、この集合の文字だけにします。
対処すべき側を文字列で組み立てる処理を各関数に散らさず、型の中で一度だけ行うためです。

### 引き換えの関数が、OAuth のエラーレスポンスにする

引き換えの関数は、検証の全体を一つの `try` で囲み、`WagDraft02Error` をトークンエンドポイントのエラーにして投げ直します。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
  } catch (error) {
    // `WagDraft02Error` を、RFC 6749 §5.2 の形の 400 のエラーにして投げる。
    // `error_description` は、誰が対処すべきかで始まる（draft-02 §7 の SHOULD）。
    // 対処すべき側のリンクが設定にあれば、`error_uri` に入れる（draft-02 §7 の SHOULD）。
    if (error instanceof WagDraft02Error) {
      const errorUri = wagDraft02Config.errorUris[error.actor];
      throw new TokenEndpointError({
        status: error.statusCode,
        body: {
          error: error.code,
          error_description: error.errorDescription,
          ...(errorUri === undefined ? {} : { error_uri: errorUri }),
        },
      });
    }
    throw error;
  }
```

`TokenEndpointError` は、トークンエンドポイントのパイプラインが受け取り、ほかのグラントのエラーと同じ形の JSON で、`Cache-Control: no-store` を付けて応答します。

`error_uri` については、§7 が最後の文で書いています。

> When an action can be
> taken to resolve the issue, the Authorization Server SHOULD include a
> link in error_uri.
>
> — WAG draft-02 §7

一方、セキュリティの考慮を書いた draft-02 §10 は、エラーレスポンスが伝えてしまうことを注意しています。

> Error responses (Section 7) tell any presenter which Workload
> Identity Providers an Authorization Server trusts, and error_uri
> hands a link to an unauthenticated presenter.
>
> — WAG draft-02 §10

`error_uri` に入れるリンクは、設定の `wagDraft02Config.errorUris` に、管理者向けとプラットフォーム向けに分けて書きます（[方針 2](../verify-assertion/) の `config.ts`）。
既定では書いていないので、`error_uri` は入りません。
リンクは、認証していない提示者にも渡るので、入れるかは管理者が決めるようにしました。

`WagDraft02Error` でない例外は、そのまま投げます。
登録の一覧の誤りや鍵を取得できないときの `Error` がこれに当たり、トークンエンドポイントは 500 の `server_error` で応答します。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [WAG のトークンリクエストが失敗したときの説明](./error-responses/)：上の 2 つの手順の、説明に何を書くかの検討です。誰が対処すべきかを書くことは、上に引いた §7 では SHOULD で、上に引いた §10 は、そうすると信頼している発行者が分かることを注意しているので、書き分ける案に合意しました。

## 合意

人の確認はまだです。
エラーの型に対処すべき側を持たせる形と、`errorUris` の設定の形は、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #304 で、エラーの型と、引き換えの関数のエラーの扱いを足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 11 から、このページを書き起こした。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、対処すべき側、`error_description` の文字、`error_uri` の説明に、それぞれが従う WAG draft-02 §7 と §10、RFC 6749 §5.2 の原文を足した。実装は変えていない。
