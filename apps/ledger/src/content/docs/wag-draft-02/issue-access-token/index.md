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
登録の `id` は `:` を含められないので（方針 2 の `validateWagDraft02Registrations()`）、最初の `:` で必ず二つに分けられます。
有効期間は、設定の `accessTokenExpiresIn` と、アサーションを受け付けられる残りの時間（`exp` に時刻のずれの許容 60 秒を足した時刻まで）の、短いほうです。
返す値は 1 秒以上です。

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
draft-02 §5 が、`resource` があるときは `aud` をそのリソースに絞ることを求めている（SHOULD）からです。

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
`token_type` は、`dpop` の機能があっても `Bearer` です。
DPoP の鍵に束縛するかは、ドラフトの未決の課題（§9）なので、この対応ではしません（対応のページの「しないこと」）。
ID トークンは、エンドユーザーの認証の結果を伝えるもの（OIDC Core 1.0 §2）で、WAG のトークンリクエストにはエンドユーザーの認証がないので発行しません。

## 検討事項

この方針の下にあるケースは 3 つです。

1. [アクセストークンで Agent を表す値](./agent-subject/)：上の「Agent を表す値と有効期間を決める」の、Agent を表す値の検討です。Agent のレコードを `sub` だけに結び付けてはならないことは決まっていますが、トークンに入れる値は書いていないので、`<登録の id>:<sub>` にする案に合意しました。
2. [WAG で発行するアクセストークンの有効期間](./access-token-lifetime/)：同じ手順の、有効期間の検討です。アサーションより大きく長生きさせないことは SHOULD NOT で、どう短くするかは書いていないので、短いほうに合わせる案に合意しました。
3. [WAG のトークンレスポンスにリフレッシュトークンを含めない](./no-refresh-token/)：上の「リフレッシュトークンと ID トークンを入れずに応答する」から出てきた検討です。リフレッシュトークンを発行しないことは、仕様が決めています。

## 合意

人の確認はまだです。
core の発行の関数とストアをそのまま使う形と、Bearer で ID トークンを発行しないことは、相談せずに決めました。
相談したのは、ケース 1 と 2 だけです。

## 経緯

- PR #304 で、引き換えの関数の発行の部分と、Agent を表す値と有効期間を決める関数を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 9 から、このページを書き起こした。実装は変えていない。
