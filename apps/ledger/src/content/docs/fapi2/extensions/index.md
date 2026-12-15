---
title: "関連する処理を生成した各機能の中で管理する"
description: 5機能の選び方と、それぞれが受け取る値、検証、保存、応答を追います。
status: implemented
prs: [ 314 ]
focus: [ registration, auth, par, decision, issuance, revoke ]
---

## このページを読む目的

どの指定でどのファイルが生成されるか、処理を変更するときにどこから読み始めるかを確認します。

## 判断してほしいこと

通常の OP でも個別に選べることと、`--fapi2` で使う機能の範囲が分かりますか。
独自のストアや登録ポリシーを移す際に、検査を残す場所を特定できますか。

## いま見ているところ

[試験で使う OP](../checks/) の生成時に検証処理を選びます。Hono、Express、Fastify では `features/` に、Next.js では `_oidc-provider/features/` に実装が入ります。以下の抜粋は Hono のものです。

## 実装

### 機能を選ぶ

5機能は既定ではすべて無効です。通常の生成では `--enable` に機能名を指定します。`--fapi2` は認可コードと Client Credentials を対象にした設定です。動的登録と CIBA はこの設定に含めず、組み合わせる指定も受け付けません。

| 機能名 | `--fapi2` での選択 | 入口と出力 |
|---|---|---|
| `par` | 必須 | `POST /par` から `request_uri` を発行し、認可で解決 |
| `jarm` | 追加指定 | 認可と同意の結果を `response` に格納 |
| `jwt-introspection-response` | 必須 | `POST /introspect` で要求された場合に JWT を返す。照会機能に依存 |
| `dynamic-client-registration` | 対象外 | `POST /register` でクライアントの設定を検証して登録 |
| `ciba` | 対象外 | バックチャネルで受け付け、利用者の判断を経てポーリングに応答 |

### PAR で要求を預かる

`par/par-request.ts` でクライアントとパラメーターを確認します。認証後に署名を確認し、認可に使う値をストアへ預けます。
`par/store-contract.ts` が保存と消費の契約、`par/store.ts` がメモリー上の実装です。
[同意前の再訪を許す構成](../authorize/)では読み取りと消費を分けます。ストアを置き換える場合も、最後の消費に成功できるのは一度だけです。

```ts title="apps/hono/src/oidc-provider/features/par/resolve-request-uri.ts"
  const record = options.deferConsumption
    ? await options.store.read?.(requestUri)
    : await options.store.consume(requestUri);
  if (!record) {
    throw new PushedRequestUriError('invalid_request_uri', OPAQUE_RESOLUTION_FAILURE_DESCRIPTION);
  }
```

### JARM で判断を返す

`jarm/request-mode.ts` で要求を分類し、`jarm/response-mode.ts` で応答を組み立てます。ログインや同意を挟むときは `responseMode` を保存します。
[承認と拒否](../authorize/response/)で同じ鍵の検査を通り、登録された戻り先のクエリに署名した応答だけを追加します。

```ts title="apps/hono/src/oidc-provider/features/jarm/response-jwt.ts"
  claims['iss'] = options.issuer;
  claims['aud'] = options.clientId;
  claims['exp'] = issuedAtSeconds + lifetimeSeconds;

  const alg = options.signingAlg ?? 'RS256';
  if (getJwaAlgorithm(options.signingKey.privateKey) !== alg) throw new Error('Signing algorithm does not match key');
  return signJwt({ alg, kid: options.signingKey.keyId }, claims, options.signingKey.privateKey);
```

### 照会で開示する内容を決める

`jwt-introspection-response/accept.ts` で要求された形式を確認します。JWT を返すときは照会者が発行先または宛先かを確認します。どちらにも該当しなければ有効性を示す `active: false` だけを残し、[結果に署名](../resource/introspection/)します。通常の JSON 形式も引き続き利用できます。

```ts title="apps/hono/src/oidc-provider/features/jwt-introspection-response/audience.ts"
  if (response.client_id === callerClientId) {
    return response;
  }
  if (response.aud === callerClientId) {
    return response;
  }
  if (Array.isArray(response.aud) && response.aud.includes(callerClientId)) {
    return response;
  }
  return INACTIVE_INTROSPECTION_RESPONSE;
}
```

### 動的クライアント登録で認証情報を受け付ける

公開前に初期アクセストークンや登録者の制限を設定してください。`dynamic-client-registration` では、本文を読み、ソフトウェアステートメントを使う場合はその検証結果を反映します。続いて戻り先、許可するフロー、[認証方法と鍵](../register/)を検査します。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/registration-request.ts"
  if (tokenEndpointAuthMethod === 'private_key_jwt' && validated.jwks === undefined && validated.jwksUri === undefined) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      'private_key_jwt requires jwks or jwks_uri',
    );
  }
```

DPoP と mTLS を選んだ場合は、各機能の `steps/` で束縛の登録値を検査します。両方式を同時に必須にする登録は拒否します。クライアントを保存してから識別子を返し、以後は静的登録で見つからなかった相手をこのストアで検索します。登録後に再起動しても情報を保つ場合はストアを差し替えます。

### CIBA で利用者の判断を引き継ぐ

`ciba/backchannel-authentication-request.ts` ではクライアント認証を経た要求から利用者を特定し、有効期間と確認用の情報を記録します。`verification.ts` はログインの試行、本人の承認待ち一覧、承認と拒否を扱います。
`ciba-grant.ts` はポーリングの間隔、期限、要求を預けた相手を確認します。拒否を伝えるか、承認済みの要求を一度だけ消費して[発行処理](../token/)へ渡します。

```ts title="apps/hono/src/oidc-provider/features/ciba/ciba-grant.ts"
  const consumed = await store.consume(record.authReqId);
  if (
    consumed === null ||
    consumed.status !== 'approved' ||
    consumed.authTime === undefined ||
    consumed.grantId === undefined
  ) {
    throw new CibaGrantError('invalid_grant', INVALID_AUTH_REQ_ID_MESSAGE);
  }
```

`request-store.ts` は認証要求とログイン用の状態を別々に管理します。複数のサーバーで運用する際は、両方を共有し、取り出しと削除を一つの操作で行ってください。対象は CIBA Core のポーリング方式です。FAPI-CIBA の適合性は確認していません。

### 既存の OP を切り替える

旧版の5機能のサブパスは削除しました。現在の依存バージョンを固定し、同じ指定で別の場所に再生成します。生成先のストア、鍵、クライアント登録、独自の検証を見比べて移してください。
CLI のテストでは4フレームワークについて、5機能を同時に選んだ生成物と、署名を要求する `--fapi2` の生成物を読み、実験パッケージの参照やテスト専用ファイルが入らないことを確認します。

## 検討事項

移管ではプロトコルの判断を変更していません。PAR の受付、要求署名、認可応答と照会の署名については、それぞれの処理のページに根拠とテストを記録しています。動的登録と CIBA は各機能のテストで確認し、認定表の試験対象とは区別しています。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、CLI の生成元、単体テスト、サンプル、動作確認用 OP、ガイドを移管先にそろえました。
