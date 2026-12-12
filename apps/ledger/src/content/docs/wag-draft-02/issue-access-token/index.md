---
title: "Agent のアクセストークンを発行する"
description: 方針で決めたリソースとスコープで、登録と sub の組で Agent を表すアクセストークンを、アサーションより長生きしない有効期間で発行し、リフレッシュトークンは発行しない実装。
status: implemented
focus: [issue]
prs: [304]
---

## このページを読む目的

[方針 3](../grant-permissions/) が決めたリソースとスコープで、アクセストークンを発行するところを読むページです。
アクセストークンとそのレコードに何を入れるかを、引き換えの関数の後半のコードで示します。
ここまでで、WAG を引き換えて成功する流れを読み終えます。
失敗したときの流れは、次の [方針 5](../explain-errors/) で読みます。

## 判断してほしいこと

- アクセストークンの発行に、core の `buildAccessTokenPayload()` と発行の関数をそのまま使い、ほかのグラントと同じ形式（設定の `accessTokenFormat`）で発行する形でよいか。
- WAG で発行するトークンを、`dpop` の機能があっても Bearer にし、ID トークンも発行しないことでよいか。
- 送信者制約のあるアクセストークンだけを発行する設定（`requireSenderConstrainedAccessTokens`）を `true` にした OP では、WAG を引き換えないことでよいか。この振る舞いは、FAPI 2.0 の土台の対応（PR #305）が、この対応の入った main を取り込んだときに足しました。

細かな振る舞いの判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の「Agent のアクセストークンを発行する」を扱います。
手前の「リソースとスコープを決める」で、`aud` にするリソースと、発行するスコープが決まっています。
ここで成功のトークンレスポンスを返し、トークンエンドポイントの処理は終わります。

## 実装

### Agent を表す値と有効期間を決める

引き換えの関数は、発行の前に、Agent を表す値と、アクセストークンの有効期間を決めます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    // Agent を表す値は、登録と `sub` の組である（draft-02 §4 の MUST）。
    // この認可サーバーにクライアントの登録はないので、`client_id` にも同じ値を使う。
    const agent = wagDraft02AgentSubject(registration, claims.sub);

    // アクセストークンが、アサーションを受け付けられる時刻より後まで有効にならないようにする（draft-02 §5 の SHOULD NOT）。
    const expiresIn = resolveWagDraft02ExpiresIn({
      accessTokenExpiresIn: config.accessTokenExpiresIn,
      assertionExpiresAt: claims.exp,
    });
```

experimental の 2 つの関数は、次のとおりです。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（resolveWagDraft02ExpiresIn と wagDraft02AgentSubject）"
export function resolveWagDraft02ExpiresIn(options: {
  accessTokenExpiresIn: number;
  assertionExpiresAt: number;
  now?: Date;
}): number {
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const remaining = options.assertionExpiresAt + WAG_DRAFT_02_CLOCK_SKEW_SEC - nowSeconds;
  return Math.max(1, Math.min(options.accessTokenExpiresIn, remaining));
}

export function wagDraft02AgentSubject(registration: WagDraft02Registration, sub: string): string {
  return `${registration.id}:${sub}`;
}
```

Agent を表す値は、`<登録の id>:<アサーションの sub>` です。
Agent Identifier を定める draft-02 §4 は、認可サーバーが Agent のレコードをどう持つかを決めています。

> An Authorization Server MUST associate records
> for an Agent with its Workload Identity Provider and sub value, never
> on its sub value alone.
>
> — WAG draft-02 §4

登録の `id` を前に付けるのは、レコードを、Workload Identity Provider の登録と `sub` の組に結び付けるためです。
登録の `id` は `:` を含められないので（方針 2 の `validateWagDraft02Registrations()`）、最初の `:` で必ず二つに分けられます。
有効期間は、設定の `accessTokenExpiresIn` と、アサーションを受け付けられる残りの時間（`exp` に時刻のずれの許容 60 秒を足した時刻まで）の、短いほうです。
返す値は 1 秒以上です。
短いほうに合わせるのは、WAG のトークンリクエストを定める §5 が、次のように定めているからです。

> The Authorization Server MUST NOT
> issue refresh tokens for this grant and SHOULD NOT issue access
> tokens that outlive the assertion by a significant period ([RFC7521],
> Section 4.1).
>
> — WAG draft-02 §5

文の後半が有効期間の定めで、前半のリフレッシュトークンは、下の「リフレッシュトークンと ID トークンを入れずに応答する」で扱います。

### ほかのグラントと同じ形式で発行し、レコードを保存する

発行は、core の関数で、ほかのグラントと同じように行います。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    // 設定の `accessTokenFormat` に従って、アクセストークンの発行方式を選ぶ（既定は JWT）。
    const accessTokenIssuer: AccessTokenIssuer =
      config.accessTokenFormat === 'opaque' ? createOpaqueAccessTokenIssuer() : createJwtAccessTokenIssuer();
    // 新しいトークンには、登録された鍵のうち最初の鍵で署名する（`SigningKeyProvider` の決まり）。
    const signingKey: SigningKey = deps.signingKeys[0];

    // `aud` は、求められたリソースだけにする（draft-02 §5 の SHOULD）。
    const audience = [resource];
    const issuedAt = Math.floor(Date.now() / 1000);
    const accessTokenPayload = buildAccessTokenPayload({
      issuer: config.issuer,
      subject: agent,
      clientId: agent,
      scope,
      audience,
      expiresIn,
      issuedAt,
    });
    const accessToken = await accessTokenIssuer.issue({
      payload: accessTokenPayload,
      privateKey: signingKey.privateKey,
      keyId: signingKey.keyId,
    });

    // アクセストークンのレコードを保存し、イントロスペクションと失効のエンドポイントが読めるようにする。
    // レコードも、登録と `sub` の組で Agent を表す（draft-02 §4 の MUST）。
    await deps.accessTokenStore.set(accessToken, {
      sub: agent,
      clientId: agent,
      scope,
      expiresAt: issuedAt + expiresIn,
      iat: issuedAt,
      nbf: issuedAt,
      audience,
      issuer: config.issuer,
      jti: accessTokenPayload.jti,
    });
```

`sub` と `client_id` には、どちらも Agent を表す値を入れます。
この認可サーバーには、Agent のクライアントの登録がないからです。
`aud` は、方針 3 で決めたリソースだけにします。
ほかのグラントと違い、UserInfo エンドポイントは `aud` に入れません。
同じ §5 が、`resource` があるときは、アクセストークンの `aud` をそのリソースに絞るよう求めているからです。

> The resource parameter [RFC8707] is
> RECOMMENDED; an Authorization Server SHOULD restrict the audience of
> the access token it issues to that resource and MAY refuse a request
> that lacks it with invalid_target ([RFC8707], Section 2).
>
> — WAG draft-02 §5

アクセストークンのストアに、ほかのグラントと同じ形のレコードを保存するので、イントロスペクションと失効のエンドポイントは、WAG のトークンも変えずに扱えます。
ストアの必須のメソッドは増やしていません。

### リフレッシュトークンと ID トークンを入れずに応答する

最後に、200 のトークンレスポンスを返します。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    // 200 でトークンレスポンスを返す。
    // リフレッシュトークンは入れない（draft-02 §5 の MUST NOT）。ID トークンも入れない。
    return respondToken({
      status: 200,
      body: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        ...(scope.length > 0 ? { scope: scope.join(' ') } : {}),
      },
    });
```

`respondToken()` は、トークンエンドポイントの `[respond]` と同じ関数で、`Cache-Control: no-store` を付けて応答します。
リフレッシュトークンを入れないのは、上に引いた §5 の文の前半のとおりです。
`token_type` は、`dpop` の機能があっても `Bearer` です。
所持の証明は、ドラフトが未決の課題を並べる §9 に挙がっているので、この対応では DPoP の鍵に束縛しません（対応のページの「しないこと」）。
後から入った `mtls` の機能があっても、クライアント証明書に束縛しません。

> Proof of possession: the grant is a bearer assertion and no client
> authentication is required; whether to name a hardening (sender-
> constrained access tokens, authenticating the presenting instance,
> or the Platform authenticating as a client) and which, if any, to
> require.
>
> — WAG draft-02 §9

束縛しないトークンしか発行できないので、送信者制約のあるアクセストークンだけを発行する設定（`requireSenderConstrainedAccessTokens`）を `true` にした OP では、この関数は WAG を引き換えず、アサーションを検証する前に 400 の `invalid_request` で拒否します。
この設定と拒否は、この対応のものではなく、FAPI 2.0 の土台の対応（PR #305）が足しました。
設定が何を拒否するかは、ケース [送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](../../fapi-2-0-foundation/sender-constrained-access-tokens/unbound-request-when-sender-constraint-required/) が決め、この関数に検査を置いた理由は、実装方針 [送信者制約のないアクセストークンを発行しない](../../fapi-2-0-foundation/sender-constrained-access-tokens/) が書いています。
設定の既定は `false` で、そのときの振る舞いは、このページのとおりです。

ID トークンは、ID トークンを定める OIDC Core 1.0 §2 のとおり、エンドユーザーの認証の結果を伝えるものです。

> The primary extension that OpenID Connect makes to OAuth 2.0 to
> enable End-Users to be Authenticated is the ID Token data structure.
> The ID Token is a security token that contains Claims about the
> Authentication of an End-User by an Authorization Server when using a
> Client, and potentially other requested Claims.
>
> — OIDC Core 1.0 §2

WAG のトークンリクエストにはエンドユーザーの認証がないので、ID トークンは発行しません。

## 検討事項

この方針の下にあるケースは 3 つです。

1. [アクセストークンで Agent を表す値](./agent-subject/)：上の「Agent を表す値と有効期間を決める」の、Agent を表す値の検討です。Agent のレコードを `sub` だけに結び付けてはならないことは上に引いた §4 が決めていますが、トークンに入れる値は書いていないので、`<登録の id>:<sub>` にする案に合意しました。
2. [WAG で発行するアクセストークンの有効期間](./access-token-lifetime/)：同じ手順の、有効期間の検討です。アサーションより大きく長生きさせないことは、上に引いた §5 の文で SHOULD NOT で、どう短くするかは書いていないので、短いほうに合わせる案に合意しました。
3. [WAG のトークンレスポンスにリフレッシュトークンを含めない](./no-refresh-token/)：上の「リフレッシュトークンと ID トークンを入れずに応答する」から出てきた検討です。リフレッシュトークンを発行しないことは、上に引いた §5 の文が決めています。

## 合意

人の確認はまだです。
core の発行の関数とストアをそのまま使う形と、Bearer で ID トークンを発行しないことは、相談せずに決めました。
相談したのは、ケース 1 と 2 だけです。

## 経緯

- PR #304 で、引き換えの関数の発行の部分と、Agent を表す値と有効期間を決める関数を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 9 から、このページを書き起こした。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、Agent を表す値、有効期間、`aud`、リフレッシュトークン、DPoP、ID トークンの説明に、それぞれが従う WAG draft-02 §4、§5、§9 と OIDC Core 1.0 §2 の原文を足した。実装は変えていない。
- 2026-12-12 に、FAPI 2.0 の土台と mTLS の対応の PR #305 が、この対応の入った main を取り込んだ。設定 `requireSenderConstrainedAccessTokens` が `true` の OP では、`redeemPresentedWagDraft02()` が WAG を 400 の `invalid_request` で拒否するようにした。発行するトークンが `Bearer` であることと、設定が `false`（既定）のときの振る舞いは変えていない。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` の `redeemPresentedWagDraft02` にある。
