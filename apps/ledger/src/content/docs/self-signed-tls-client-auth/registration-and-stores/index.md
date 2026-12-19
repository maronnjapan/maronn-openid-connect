---
title: "証明書の登録（JWK の x5c）と、方法の保存先を用意する"
description: 登録した JWK の x5c を残すこと、鍵の用途の既定、SQL と KV の保存先、ディスカバリと動的クライアント登録の設定の実装。
status: implemented
focus: [register]
prs: [305]
---

## このページを読む目的

クライアントが、認証の方法と証明書を、どう登録できるようにしたかを読むページです。
[方針 2](../match-registered-certificate/) の照合は、登録した JWK の `x5c` を読みます。
これまでの OP は `x5c` を捨てていたので、残す側を変える必要がありました。
あわせて、新しい方法を保存先に書けるようにし、ディスカバリで知らせるようにしました。
このページには、相談せずに決めた点が多くあります。

## 判断してほしいこと

- 形の正しくない `x5c` を、登録のエラーにせず、`x5c` だけを取り除いて鍵は残す扱いでよいか。
- 鍵の用途の既定に `self_signed_tls_client_auth` を足したので、`--enable mtls` を付けない OP でも、登録した鍵がこの用途で読めるようになる。これでよいか。
- SQL の保存先の CHECK 制約を広げたので、前の CLI で作ったデータベースは、この方法のクライアントを登録する前にテーブルを作り直す必要がある。この移し方でよいか。手順は SQLite でだけ確かめている。
- 動的クライアント登録が、既定ではこの方法の登録を受け付けないことでよいか。設定 `tokenEndpointAuthMethods` に挙げた OP でだけ受け付ける。
- 動的クライアント登録が、この方法を登録するクライアントに、証明書（`x5c` を持つ JWK か `jwks_uri`）の登録を求めないことでよいか。証明書の無い登録は受け付けるが、そのクライアントは認証できない。
- ディスカバリに足すのを `token_endpoint_auth_methods_supported` だけにし、イントロスペクションとリボケーションのエンドポイントの一覧には足さないことでよいか。

## いま見ているところ

図の最初の「クライアントを登録する」です。
ここで登録した方法と証明書を、後の「提示された証明書が、登録した証明書のどれかと同じか」（方針 2）と「使われた方法を決め、登録した方法と照らす」（[方針 1](../auth-method-in-core/)）が読みます。
登録の入口は 3 つあります。
設定やデータベースへの直接の登録、`jwks_uri` からの取得、動的クライアント登録です。

## 実装

### JWK に x5c を足し、正規化で捨てないようにする

core の `Jwk` に、証明書のチェーンを入れるメンバー `x5c` を足しました。

```ts title="apps/hono/src/oidc-provider/core/jwks.ts（抜粋）"
export interface Jwk {
  kty: string;
  use: string;
  alg: string;
  kid?: string;
  // RSA parameters
  n?: string;
  e?: string;
  // EC parameters
  crv?: string;
  x?: string;
  y?: string;
  /**
   * X.509 の証明書のチェーン（RFC 7517 §4.7）。各要素は証明書の DER の base64（base64url ではない）で、最初の要素がこの鍵の証明書である。
   * 自己署名の証明書で認証するクライアント（`self_signed_tls_client_auth`、RFC 8705 §2.2.2）は、証明書をここに入れて登録する。
   * core は中身を解析せず、最初の証明書の鍵がほかのメンバーの鍵と同じかどうかも確かめない。
   */
  x5c?: string[];
```

JWK を受け取る 2 つの正規化は、理解するメンバーだけを選んで新しいオブジェクトを作るので、これまでは `x5c` を必ず落としていました。
`x5c` の形を確かめる関数を core に置き、どちらの正規化も、形が正しければ残すようにしました。

```ts title="apps/hono/src/oidc-provider/core/client-jwks-uri.ts（抜粋）"
/** `x5c` の要素の形: 証明書の DER の base64（RFC 7517 §4.7。base64url ではない）。 */
const BASE64_CERTIFICATE = /^[A-Za-z0-9+/]+={0,2}$/;

// …

export function readJwkCertificateChain(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const chain: string[] = [];
  for (const certificate of value) {
    if (typeof certificate !== 'string' || !BASE64_CERTIFICATE.test(certificate)) return undefined;
    chain.push(certificate);
  }
  return chain;
}
```

`jwks_uri` から取得した JWK の正規化（`parseClientJwkSet()` が呼ぶ `toSigningJwk()`）は、次のように `x5c` を足します。

```ts title="apps/hono/src/oidc-provider/core/client-jwks-uri.ts（toSigningJwk の抜粋）"
  const x5c = readJwkCertificateChain(entry['x5c']);
  const common = kid === undefined ? {} : { kid };

  if (kty === 'RSA') {
    const { n, e } = entry;
    if (typeof n !== 'string' || typeof e !== 'string') return undefined;
    const signingAlg = resolveJwkSigningAlg({ kty, ...(alg === undefined ? {} : { alg }) });
    if (signingAlg === undefined || !hasRsaModulusOfAtLeast(n, MIN_RSA_MODULUS_BITS)) return undefined;
    return { kty: 'RSA', ...common, use: 'sig', alg: signingAlg, n, e, ...(x5c === undefined ? {} : { x5c }) };
  }
```

動的クライアント登録の JWK の正規化（`packages/experimental` の `validateJwk()`）も、同じ関数を使います。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/metadata-values.ts（validateJwk の抜粋）"
  const x5c = readJwkCertificateChain(value['x5c']);
  const common = { ...(kid === undefined ? {} : { kid: kid as string }), use: 'sig' };
  const certificates = x5c === undefined ? {} : { x5c };

  if (value['kty'] === 'RSA') {
    const n = value['n'];
    const e = value['e'];
    if (typeof n !== 'string' || typeof e !== 'string') {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    const rsaAlg = alg ?? 'RS256';
    if (!RSA_ALGORITHMS.includes(rsaAlg)) {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    return { kty: 'RSA', ...common, alg: rsaAlg, n, e, ...certificates };
```

残すのは、空でない base64 の文字列だけの、空でない配列です。
それ以外の形の `x5c` は、エラーにせず、`x5c` だけを取り除いて鍵は残します。
形の正しくない `x5c` を登録のエラーにする形は採りませんでした。
`x5c` はこれまで黙って捨てていたメンバーなので、拒否に変えると、いま通っている登録が通らなくなるためです。
`x5c` を取り除いた鍵は、これまでどおり署名の検証に使えます。
動的クライアント登録のレスポンスの `jwks` にも、残した `x5c` が出るようになります。
この変更は機能 `mtls` の外にあるので、`--enable mtls` を付けない OP でも同じに変わります。

### 鍵の用途の既定に、証明書の用途を足す

方針 2 で見たとおり、照合は用途 `self_signed_tls_client_auth` の鍵だけを読みます。
`jwks_uri` を登録したクライアントと、動的に登録したクライアントの鍵が、この用途でも読めるように、2 つの設定の既定に用途を足しました。

```ts title="apps/hono/src/oidc-provider/config.ts（既定の設定の抜粋）"
  clientJwksUriPurposes: ['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth'],
```

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/config.ts（既定の設定の抜粋）"
    tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'],
    grantTypes: ['authorization_code', 'refresh_token', 'implicit'],
    jwksPurposes: ['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth'],
```

`clientJwksUriPurposes` は、クライアントの `jwks_uri` の鍵をどの用途に使うかの設定です。
`jwksPurposes` は、動的クライアント登録が、登録した `jwks` の鍵をどの用途に割り当てるかの設定です。
どちらも機能 `mtls` の外の設定なので、`--enable mtls` を付けない OP でも、既定が変わります。
その OP には照合のブロックが無いので、用途が増えても、この用途の鍵を読む処理はありません。

上の 2 つ目のコードの `tokenEndpointAuthMethods` には、`self_signed_tls_client_auth` を足していません。
動的クライアント登録は、利用者が設定にこの方法を挙げた OP でだけ、この方法の登録を受け付けます。
既定の 4 つは、生成したままのクライアント認証のステップが確かめられる方法です。
この設定は機能 `mtls` の外にあり、機能を持たない OP でも同じ既定を持つので、既定には足しませんでした。
機能を持たない OP がこの方法の登録を受け付けると、認証できないクライアントが登録されるためです。

動的クライアント登録は、この方法を登録するクライアントが、証明書（`x5c` を持つ JWK か `jwks_uri`）を登録したかどうかを確かめません。
証明書の無い登録は受け付けますが、そのクライアントは認証できません。

### SQL の保存先は、方法の CHECK 制約を広げる

SQL の保存先は、クライアントの認証の方法を、`client_auths` の行で持ちます。
方法の列の CHECK 制約に、mTLS の二つの方法を足しました。

```sql title="apps/hono/src/oidc-provider/db/sql/schema.ts（SCHEMA の抜粋）"
CREATE TABLE IF NOT EXISTS client_auths (
  id               TEXT PRIMARY KEY,
  client_id        TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  client_auth_type VARCHAR(1000) NOT NULL
    CHECK (client_auth_type IN ('client_secret_basic', 'client_secret_post', 'private_key_jwt', 'tls_client_auth', 'self_signed_tls_client_auth')),
  UNIQUE (id, client_auth_type)
);
```

シークレットを入れるテーブルの CHECK 制約は、変えていません。

```sql title="apps/hono/src/oidc-provider/db/sql/schema.ts（SCHEMA の抜粋）"
CREATE TABLE IF NOT EXISTS client_secrets (
  id               TEXT PRIMARY KEY,
  client_auth_type VARCHAR(1000) NOT NULL
    CHECK (client_auth_type IN ('client_secret_basic', 'client_secret_post')),
  secret           VARCHAR(5000) NOT NULL,
  FOREIGN KEY (id, client_auth_type)
    REFERENCES client_auths (id, client_auth_type) ON DELETE CASCADE
);
```

シークレットを持つ二つの方法のままなので、mTLS の方法の行に、シークレットの行を付けることはできません。
mTLS の方法の行は、`private_key_jwt` と同じく、シークレットの行を持ちません。
同じ文は、`apps/hono/src/oidc-provider/db/sql/schema.sql` にもあります。

クライアントを読み書きする関数は、シークレットを持つ方法かどうかを一つの関数で見分け、mTLS の方法の行にはシークレットの行を作りません。

```ts title="apps/hono/src/oidc-provider/db/sql/clients.ts（抜粋）"
/** The client_auth_type values whose row has a client_secrets row: the methods that present the client_secret. */
const SECRET_CLIENT_AUTH_TYPES: readonly string[] = ['client_secret_basic', 'client_secret_post'];

// …

function isSecretClientAuthType(clientAuthType: string): boolean {
  return SECRET_CLIENT_AUTH_TYPES.includes(clientAuthType);
}

// …

  // シークレットの方式の行はシークレットを持ち、`private_key_jwt` の行（OIDC Core 1.0 §9）と、証明書で認証する方式の行（RFC 8705 §2）はシークレットを持たない。
  const auths: Array<{ id: string; method: ClientAuthType; secretHash?: string }> = [];
  for (const method of methods) {
    if (!isSecretClientAuthType(method)) {
      auths.push({ id: await childRowId(client.clientId, 'client_auths', method), method });
    } else if (secretHash !== undefined) {
      auths.push({ id: await childRowId(client.clientId, 'client_auths', method), method, secretHash });
    }
  }
```

CHECK 制約は、`CREATE TABLE IF NOT EXISTS` をもう一度実行しても変わりません。
そのため、前の CLI で作った SQL のデータベースは、この二つの方法のクライアントを登録する前に、`client_auths` と `client_secrets` を作り直す必要があります。
手順は、CLI の README の「SQL のテーブル（--db sql）」と、ドキュメントの mTLS のガイドに書きました。
この手順は、SQLite でだけ確かめています。
Cloudflare D1 と PostgreSQL では確かめていません。
この二つの方法を使わないデータベースは、作り直さなくても動きます。

メモリの保存先は変えていません。

### KV の保存先は、レコードの型に方法を足す

KV の保存先は、クライアントのレコードの `client_auths` に、方法ごとの要素を持ちます。
要素の型に、シークレットを持たない方法として、mTLS の二つを足しました。

```ts title="apps/hono/src/oidc-provider/db/kv/keys.ts（抜粋）"
export type ClientAuthRecord =
  | { client_auth_type: 'client_secret_basic' | 'client_secret_post'; secret: string }
  | { client_auth_type: 'private_key_jwt' | 'tls_client_auth' | 'self_signed_tls_client_auth' };
```

KV の保存先で変えたのは、この型と、それを読み書きする関数（`apps/hono/src/oidc-provider/db/kv/clients.ts`）です。
mTLS の方法は、`private_key_jwt` と同じく、シークレットを持たない要素として読み書きします。

### ディスカバリで、方法を知らせる

機能 `mtls` が、ディスカバリの `token_endpoint_auth_methods_supported` に、方法を足します。

```ts title="apps/hono/src/oidc-provider/features/mtls/feature.ts（抜粋）"
  discovery: (_issuer, config) => {
    const aliases = publishedMtlsEndpointAliases(config);
    return {
      tls_client_certificate_bound_access_tokens: true,
      token_endpoint_auth_methods_supported: [TLS_CLIENT_AUTH_METHOD, SELF_SIGNED_TLS_CLIENT_AUTH_METHOD],
      ...(Object.keys(aliases).length === 0 ? {} : { mtls_endpoint_aliases: aliases }),
    };
  },
```

上のコードは、いまのファイルです。
この対応で足したのは `self_signed_tls_client_auth` で、`tls_client_auth` は、後の対応 [PKI の証明書でクライアントを認証する](../../tls-client-auth/) が足しました。
背景に書いたとおり、OIDF Conformance Suite は、この一覧を見て、クライアント認証が MTLS の組み合わせを実行するかを決めます。

イントロスペクションとリボケーションのエンドポイントの認証方法の一覧（`introspection_endpoint_auth_methods_supported` と `revocation_endpoint_auth_methods_supported`）には、足していません。
この二つのエンドポイントも同じ方法で認証しますが、一覧はそれぞれの機能が出しているままです。

Next.js には、同じ設定、スキーマ、保存先の関数、機能の定義を、`apps/nextjs/src/app/_oidc-provider/` の下の同じファイル名で置きました。

## 検討事項

この方針の下にケースはありません。
このページで決めたことには、OP の応答に関わるものがあります。
動的クライアント登録が既定ではこの方法を受け付けないこと、証明書の無い登録を受け付けること、ディスカバリの一覧に足す範囲です。
これらは、条文を根拠にしたケースの記録にしていません。
仕様が一つに決めている振る舞いではなく、私が実装のときに相談せずに決めたことなので、「判断してほしいこと」に並べました。
選ぶ余地があるケースとして扱うべきものがあれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
このページの内容は、どれも相談せずに決めました。
保存先の変更と、鍵の用途の既定は、はじめの計画には無く、実装のときに足したものです。

## 経緯

- PR #305 で、core の `Jwk` に `x5c` を足し、`jwks_uri` と動的クライアント登録の JWK の正規化が `x5c` を残すようにした。鍵の用途の既定、SQL のスキーマ、KV のレコードの型、ディスカバリを変えた。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 5、7、8 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
