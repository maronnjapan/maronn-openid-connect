---
title: "アサーションを、experimental の関数で一つずつ検証する"
description: 引き換えの関数が、登録の照合、署名、クレームの順に、experimental パッケージの関数を一つずつ呼んでアサーションを検証する実装。
status: implemented
focus: [match, signature, claims]
prs: [304]
---

## このページを読む目的

[方針 1](../token-endpoint-blocks/) で置いた 2 つのブロックが呼ぶ、引き換えの関数 `redeemPresentedWagDraft02()` の前半を読むページです。
方針 1 で `typ` が `oauth-wag+jwt` だと分かったアサーションを、どの順に、どの関数で検証するかを示します。
検証を `@maronn-openid-connect/experimental/wag-draft-02` の関数に分けた理由と、署名を検証する鍵の取り方も、ここに書きました。
検証を通ったクレームをどう使うかは、次の [方針 3](../grant-permissions/) から読みます。

## 判断してほしいこと

- 検証を experimental パッケージの独立した関数に分け、生成コードが一つずつ順に呼ぶ形でよいか。ID-JAG の引き換えのように、一つの関数にまとめる形は採っていません。
- JWK Set の URL から鍵を取るときに、実行環境の `fetch` をそのまま使い、URL ごとに 300 秒キャッシュすることでよいか。
- 開発用に、`http` の発行者と JWK Set の URL を許す設定（`allowInsecureIssuers`、既定は false）を持つことでよいか。

細かな振る舞いの判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の「Workload Identity Provider の登録を照合する」「一致した登録の鍵で署名を検証する」「クレームを検証する」の 3 つの箱を扱います。
手前の分かれ道で、アサーションの `typ` が `oauth-wag+jwt` であることは確かめ済みです。
ただし、署名はまだ確かめていないので、アサーションの中身は、ここを通るまで信頼できません。
3 つのどれかで失敗すると、図の「エラーを返す」へ進みます。
後には、方針 3 の「リソースとスコープを決める」が続きます。

## 実装

### 検証を、experimental の関数に分けて順に呼ぶ

`redeemPresentedWagDraft02()` の前半は、次のとおりです。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    const presented = readWagDraft02Request(params);
    if (presented === undefined) return undefined;
    const { wagRequest, assertion } = presented;

    const config = deps.config;

    // 登録の一覧が、一つのアサーションが二つ以上の登録に一致しない形であることを確かめる（draft-02 §6.1 の MUST）。
    // 落ちるのは設定の誤りなので、500 の `server_error` になる。
    validateWagDraft02Registrations(wagDraft02Config.registrations, {
      allowInsecureIssuers: wagDraft02Config.allowInsecureIssuers,
    });

    // アサーションに一致する登録を探す。なければ `invalid_grant` で拒否する（draft-02 §6.1 の MUST）。
    // 登録の一覧は既定で空なので、登録を足すまでは、どのアサーションもここで拒否する。
    const registration = matchWagDraft02Registration(wagDraft02Config.registrations, assertion.claims);

    // 一致した登録の issuer identifier に設定した鍵でだけ、署名を検証する（draft-02 §6.1 の MUST）。
    await verifyWagDraft02Signature({ assertion, jwks: await resolveWagDraft02IssuerKeys(registration) });

    // 必須のクレーム、`aud`、時刻を確かめる（draft-02 §5.1）。
    // `aud` は issuer identifier を受け付け（MUST）、トークンエンドポイントの URL も受け付ける（MAY）。
    // issuer identifier だけにするときは、二つ目の値を取り除く。
    const claims = validateWagDraft02Claims({
      claims: assertion.claims,
      audiences: [config.issuer, `${config.issuer}/token`],
    });
```

`readWagDraft02Request()` は、方針 1 で示した、リクエストを読んで `typ` で振り分ける関数です。
その後の 4 つの関数は、どれも `packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts` にあり、`@maronn-openid-connect/experimental/wag-draft-02` で公開しています。
`resolveWagDraft02IssuerKeys()` だけは、鍵の取り方が利用者の環境によるので、生成コードの `config.ts` に置きました。

検証を独立した関数に分け、生成コードが一つずつ順に呼ぶ形にしたのは、client_credentials のステップと同じく、利用者が検証を一つずつ差し替えたり、間に独自の確認を挟んだりできるようにするためです。
ID-JAG の引き換え（`processIdJagRedemptionRequest()`）のように、検証の全体を一つの関数にまとめる形は採りませんでした。
鍵の取得（ネットワーク）を、登録の照合と署名の検証の間に挟む必要があるからです。

ID-JAG のモジュールとは、定数も関数も共有しません。
どちらも実験的な機能で、ドラフトの改版に合わせて別々に変わるからです。

### 登録の一覧を検査し、一致する登録を探す

信頼する Workload Identity Provider は、設定の `wagDraft02Config.registrations` に書きます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/config.ts（抜粋）"
export interface WagDraft02RegistrationConfig extends WagDraft02Registration {
  jwks?: JwkSet;
  jwksUri?: string;
  permissions: (claims: WagDraft02Claims) => WagDraft02Permissions | Promise<WagDraft02Permissions>;
}

export const wagDraft02Config = shared('wagDraft02Config', () => ({
  registrations: [] as WagDraft02RegistrationConfig[],
  allowInsecureIssuers: false,
  errorUris: {} as { administrator?: string; platform?: string },
}));
```

登録は、experimental の `WagDraft02Registration` の `id`、`issuer`、任意の `tenant`（クレームの名前と値）に、鍵（`jwks` か `jwksUri`）と方針（`permissions`）を足したものです。
方針は [方針 3](../grant-permissions/) で、`errorUris` は [方針 5](../explain-errors/) で使います。
一覧の既定は空なので、登録を足すまでは、どのアサーションも拒否します。

一致の条件は、発行者の鍵と登録の照合を定める draft-02 §6.1 にあります。

> On each assertion the Authorization Server finds the Workload
> Identity Provider registration the assertion matches: iss equals the
> registration's issuer identifier by Simple String Comparison
> ([RFC7523], Section 3) and, where the registration names a claim
> (Section 6.3), the assertion carries that claim with the registered
> value.  An Authorization Server MUST ensure that an assertion can
> match at most one of its registrations.
>
> — WAG draft-02 §6.1

`validateWagDraft02Registrations()` は、この条文の 2 つ目の文に従い、一つのアサーションが二つ以上の登録に一致しない形かを、引き換えのたびに確かめます。
同じ `issuer` の登録が二つ以上あるときは、そのすべてが同じ名前のクレームを、互いに違う値で名指ししていなければなりません。
`id` の形と重複、`https` でない `issuer`、クエリやフラグメントのある `issuer` も確かめます。
落ちるのは設定の誤りなので、OAuth のエラーではなく `Error` を投げ、トークンエンドポイントは 500 の `server_error` で応答します。
`allowInsecureIssuers` を true にすると、開発用に `http` の `issuer` と `jwksUri` を許します。

一致する登録は、`matchWagDraft02Registration()` が探します。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（matchWagDraft02Registration）"
export function matchWagDraft02Registration<Registration extends WagDraft02Registration>(
  registrations: readonly Registration[],
  claims: Record<string, unknown>,
): Registration {
  const iss = claims['iss'];
  if (typeof iss !== 'string' || iss === '') {
    throw invalidAssertion('the assertion has no iss claim');
  }
  const matched = registrations.filter(
    (registration) =>
      registration.issuer === iss &&
      (registration.tenant === undefined || claims[registration.tenant.claim] === registration.tenant.value),
  );
  if (matched.length > 1) {
    throw new Error(`The assertion matches more than one WAG registration for the issuer ${iss}`);
  }
  const [registration] = matched;
  if (registration === undefined) {
    throw new WagDraft02Error(
      'invalid_grant',
      'administrator',
      'no Workload Identity Provider registration matches the assertion',
    );
  }
  return registration;
}
```

`iss` と登録の `issuer` は、上の条文の Simple String Comparison のとおり、正規化せずに文字列としてそのまま比べます。
一致する登録がないときと、署名を検証する鍵は、同じ §6.1 の次の一文が決めています。

> The Authorization Server
> MUST reject an assertion whose typ header is not oauth-wag+jwt
> (Section 5.1), comparing as described in [RFC7515], Section 4.1.9,
> MUST reject an assertion that matches no registration, MUST verify
> the signature only under a key configured or retrieved for the
> matched registration's issuer identifier - never under key material
> or key locations carried in the assertion ([RFC8725], Section 3.8 and
> [RFC8725], Section 3.10) - and MUST interpret sub and jti only within
> the scope of the matched registration.
>
> — WAG draft-02 §6.1

一致する登録がなければ、この文の 2 つ目の MUST に従い、対処すべき側を管理者にした `invalid_grant` を投げます。
二つ以上に一致することは、上の検査を通った一覧では起きないので、起きたときは設定の誤りとして `Error` を投げます。

### 一致した登録の鍵でだけ、署名を検証する

署名を検証する鍵は、`config.ts` の `resolveWagDraft02IssuerKeys()` が、一致した登録から決めます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/config.ts（resolveWagDraft02IssuerKeys）"
export async function resolveWagDraft02IssuerKeys(registration: WagDraft02RegistrationConfig): Promise<JwkSet> {
  if (registration.jwks !== undefined) return registration.jwks;
  const jwksUri = registration.jwksUri;
  if (jwksUri === undefined) {
    throw new Error(`WAG registration "${registration.id}" has neither jwks nor jwksUri`);
  }
  const protocol = new URL(jwksUri).protocol;
  if (protocol !== 'https:' && !(wagDraft02Config.allowInsecureIssuers && protocol === 'http:')) {
    throw new Error(`WAG registration "${registration.id}": jwksUri must be an https URL`);
  }

  const cached = wagDraft02JwksCache.get(jwksUri);
  if (cached !== undefined && cached.expiresAt > Date.now()) return cached.jwks;

  const response = await fetch(jwksUri, { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Fetching the JWK Set of WAG registration "${registration.id}" failed with status ${response.status}`);
  }
  const jwks = (await response.json()) as JwkSet;
  if (!Array.isArray(jwks?.keys)) {
    throw new Error(`The JWK Set of WAG registration "${registration.id}" has no keys`);
  }
  wagDraft02JwksCache.set(jwksUri, { jwks, expiresAt: Date.now() + WAG_DRAFT_02_JWKS_CACHE_TTL_MS });
  return jwks;
}
```

登録に直接書いた JWK Set（`jwks`）があればそれを、なければ JWK Set の URL（`jwksUri`）から取得した JWK Set を返します。
取得には、`id-jag` の機能と同じく、実行環境の `fetch` をそのまま使い、取得した JWK Set は URL ごとに 300 秒キャッシュします。
`OidcProviderOptions.outboundFetch` は通しません。
取りに行く URL は設定の `jwksUri` だけで、リクエストやアサーションの値からは決まらないからです。
鍵を取れないのは、アサーションを評価する前の、この OP の側の問題なので、`Error` を投げて 500 で応答します。

experimental の `verifyWagDraft02Signature()` は、この JWK Set の鍵でだけ署名を検証します。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（verifyWagDraft02Signature）"
export async function verifyWagDraft02Signature(options: {
  assertion: DecodedWagDraft02Assertion;
  jwks: JwkSet;
}): Promise<void> {
  const { header, signingInput, signature } = options.assertion;

  const alg = header['alg'];
  if (typeof alg !== 'string' || alg === '' || alg.toLowerCase() === 'none') {
    throw invalidAssertion('the assertion alg is missing or "none"');
  }
  for (const field of FORBIDDEN_KEY_HEADERS) {
    if (field in header) {
      throw invalidAssertion(`the assertion JOSE header must not carry ${field}`);
    }
  }

  const kid = header['kid'];
  const candidates =
    typeof kid === 'string' ? options.jwks.keys.filter((key) => key.kid === kid) : options.jwks.keys;
  for (const jwk of candidates) {
    if (await verifyWithJwk(signingInput, signature, jwk, alg)) return;
  }
  throw invalidAssertion(
    'the assertion signature cannot be verified with the keys registered for its issuer',
  );
}
```

鍵の出どころを一致した登録に限るのは、上に引いた §6.1 の一文の、3 つ目の MUST です。
`FORBIDDEN_KEY_HEADERS` は `jwk`、`jku`、`x5c`、`x5u` の 4 つで、鍵そのものや鍵の場所を運ぶヘッダーです。
ヘッダーの `kid` は、登録の鍵の中から候補を選ぶためにだけ使います。
`verifyWithJwk()` は、core の `importJwkForJwsVerification()` で、ヘッダーの `alg` で使ってよい鍵だけを読み込んで検証します。

### クレームを検証する

最後に、experimental の `validateWagDraft02Claims()` が、署名を確かめたクレームを検証します。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（validateWagDraft02Claims の抜粋）"
  const aud = claims['aud'];
  const audience = Array.isArray(aud) && aud.length === 1 ? (aud[0] as unknown) : aud;
  if (typeof audience !== 'string' || !options.audiences.includes(audience)) {
    throw invalidAssertion(
      'the assertion aud must be the issuer identifier of this authorization server, as a single value',
    );
  }

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const exp = claims['exp'];
  if (typeof exp !== 'number') {
    throw invalidAssertion('the assertion has no exp claim');
  }
  if (exp + leeway < nowSeconds) {
    throw invalidAssertion('the assertion has expired');
  }
```

`aud` の値は、アサーションのクレームを定める §5.1 が決めています。

> aud  REQUIRED - Identifies the Authorization Server: its issuer
> identifier [RFC8414], as a single value, as in [IDJAG],
> Section 3.1.  An Authorization Server MUST accept its issuer
> identifier as the audience; it MAY also accept its token endpoint
> URL, which [RFC7523BIS] continues to permit for authorization
> grants.
>
> — WAG draft-02 §5.1

`aud` は、引き換えの関数が渡した `audiences`（issuer identifier と、トークンエンドポイントの URL）のどちらかと一致する、一つの値でなければなりません。
文字列か、要素が一つの配列を受け付けます。
時刻は、`leeway`（`WAG_DRAFT_02_CLOCK_SKEW_SEC`、60 秒）までのずれを許します。
抜粋の外では、`iss`、`sub`、`jti` が空でない文字列であること、`iat` が未来でないこと、`nbf` があればその時刻になっていること、`scope` があれば文字列であることを確かめます。
`jti` は、あることだけを確かめ、受け付けた値は覚えません。
受け付けた `jti` を拒否しなければならないかは、ドラフトが未決の課題を並べる §9 に挙がっています。

> Replay: whether an Authorization Server is required to reject a
> jti it has already accepted while the assertion is still valid, or
> whether that stays optional as in [RFC7523], Section 3.
>
> — WAG draft-02 §9

ドラフトが決めていないので、この版では、受け付けた `jti` を拒否しません（ケース 5）。
`nickname` は読みません。

どの失敗も、対処すべき側をプラットフォームにした `invalid_grant` です。
エラーコードは、エラーレスポンスを定める §7 の、正しくないアサーションの扱いに従っています。

> An untrusted Workload Identity Provider or an invalid assertion yields
> invalid_grant ([RFC7523], Section 3.1); a missing permission yields
> invalid_scope or invalid_target ([RFC8707]) where a specific scope or
> resource is refused, otherwise invalid_grant.
>
> — WAG draft-02 §7

関数は、検証したクレームを `WagDraft02Claims` の型で返し、方針 3 と 4 はこの値を使います。

## 検討事項

この方針の下にあるケースは 5 つです。

1. [アサーションに一致する Workload Identity Provider の登録がないとき](./registration-match/)：上の「一致する登録を探す」から出てきた検討です。一致の条件と、一致しないときに拒否することは、上に引いた §6.1 の 2 つの条文が決めています。
2. [アサーションの署名を検証する鍵](./signature-keys/)：上の「一致した登録の鍵でだけ、署名を検証する」から出てきた検討です。使ってよい鍵は、上に引いた §6.1 の一文が決めています。
3. [必須のクレームが欠けた、または期限の切れたアサーション](./required-claims/)：上の「クレームを検証する」から出てきた検討です。必須のクレームは §5.1 が、正しくないアサーションのエラーコードは上に引いた §7 が決めています。必須のクレームの条文は、ケースのページで引いています。
4. [アサーションの aud がトークンエンドポイントの URL のとき](./assertion-audience/)：同じく「クレームを検証する」の `aud` の検討です。トークンエンドポイントの URL を受け付けるかは、上に引いた §5.1 で MAY なので、受け付ける案に合意しました。
5. [同じアサーションがもう一度提示されたとき](./assertion-presented-again/)：同じく「クレームを検証する」の `jti` の検討です。再提示を拒否するかは、上に引いた §9 の未決の課題なので、`jti` を覚えない案に合意しました。

## 合意

人の確認はまだです。
関数の分け方、鍵の取得とキャッシュ、開発用の設定は、相談せずに決めました。
相談したのは、ケース 4 と 5 だけです。

## 経緯

- PR #304 で、experimental の検証の関数と、引き換えの関数の検証の部分を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 1、5 から 7、10 から、このページを書き起こした。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、登録の照合、署名の鍵、`aud`、`jti`、エラーコードの説明に、それぞれが従う §6.1、§5.1、§9、§7 の原文を足した。実装は変えていない。
