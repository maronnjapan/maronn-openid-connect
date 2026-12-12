---
title: "テストと地図で確かめ、リリースする"
description: WAG の振る舞いをどのテストで確かめたかと、地図のフローで WAG のケースを試せるようにした設定、仕様の写しと検査の道具の直し、リリースの出し方。
status: implemented
focus: [dispatch, dispatchAuth, route, match, signature, claims, permissions, issue, error, metadata]
prs: [304]
---

## このページを読む目的

[方針 1](../token-endpoint-blocks/) から [方針 6](../feature-and-metadata/) が決めた振る舞いを、どのテストがどこまで確かめているかを読むページです。
地図のフローで WAG のケースを試せるようにするために足した設定と、台帳や関数の説明の検査が WAG のドラフトを読めるようにした直しも、ここに書きました。
最後に、変更をどのパッケージのどの版で出したかを示します。

## 判断してほしいこと

- 確かめた範囲で足りるか。とくに、E2E（Playwright）と BDD のシナリオを足さず、エンドポイントのテストで確かめる形でよいか。
- 地図の OP に Workload Identity Provider を登録するために、apps/hono に環境変数 `WAG_DRAFT_02_REGISTRATIONS_JSON` を足し、その変数で書ける方針を、どの Agent にも同じ範囲を許可する形だけにすることでよいか。
- リリースの出し方（cli を minor、experimental を patch、core は変えない）でよいか。

## いま見ているところ

この方針は、図の 1 か所ではなく、方針 1 から 6 が扱った部分をまとめて確かめます。
色を付けた箱は、テストが入力と出力を見ている部分です。
2 つのブロックと振り分け（トークンエンドポイントのテスト）、検証の各段と発行とエラー（experimental と引き換えの関数のテスト）、メタデータ（機能とメタデータのエンドポイントのテスト）にあたります。

## 実装

### 関数ごとのテストと、エンドポイントのテスト

テストは、3 つの層に足しました。

- experimental の関数ごとのテスト（`packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts`）：方針 2 から 5 の検証の関数を、一つずつ確かめます。
- apps/hono の機能のテスト：機能の定義（`feature.test.ts`）、鍵の取得（`config.test.ts`）、引き換えの関数（`redemption.test.ts`）、2 つのステップ（`steps/` の 2 つのテスト）です。
- トークンエンドポイントのテスト：Hono のパイプラインのテスト（`apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts`）と、Next.js の `POST /token` のテスト（`apps/nextjs/src/app/token/route.test.ts`、新しく足したファイル）です。

ケースのページの `tests` 欄が、そのケースを確かめるテストを名指ししています。
エンドポイントのテストは、Workload Identity Provider を登録し、その鍵で署名したアサーションをトークンエンドポイントへ送ります。

```ts title="apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts（抜粋）"
    /** Register the Workload Identity Provider and return an assertion it signed for one Agent. */
    async function wagOf(claims: Record<string, unknown> = {}, typ = 'oauth-wag+jwt'): Promise<string> {
      const key = await rs256Key('widp-key');
      wagDraft02Config.registrations = [
        {
          id: 'acme',
          issuer: WIDP,
          jwks: { keys: [key.publicJwk as Jwk] },
          permissions: () => ({ scopes: ['tickets:read'], resources: [RESOURCE] }),
        },
      ];
      return signTestJwt(
        key,
        { iss: WIDP, sub: 'agent/7f3d9as3', aud: TEST_ISSUER, exp: NOW + 300, iat: NOW, jti: 'wag-1', scope: 'tickets:read', ...claims },
        { typ },
      );
    }
```

機能のテストが共有する登録とアサーションの組み立ては、`apps/hono/src/test-support/wag-draft-02.ts` に置きました。
その登録の方針は、方針の決め方の例を示す draft-02 §6.2.1 から採りました。
例では、Workload Identity Provider が、アサーションに `roles` のクレームを入れます。

> The Workload Identity Provider is configured to include a claim
> such as "roles": ["databases-team"] in its assertions.
>
> — WAG draft-02 §6.2.1

チケットの管理サービスは、その役割に、チケットを読むことと、コメントを書くことを対応させます。

> At a ticket tracker, the role is mapped to less than the team
> itself has: reading tickets, and writing comments on them, in
> projects associated with the team.
>
> — WAG draft-02 §6.2.1

テストの方針も、`roles` クレームに `databases-team` があれば、`tickets:read` と `comments:write` のスコープと、チケットのリソース（`https://tickets.saas.example`）を許可します。
鍵は登録に直接書き、`jwksUri` は使わないので、テストはネットワークに出ません。

E2E（Playwright）と BDD のシナリオは足していません。
WAG にはブラウザの画面がなく、リクエストからレスポンスまでを、エンドポイントのテストで確かめられるからです。
OIDF Conformance Suite には、WAG の検査がありません。

既存の E2E のうち、`authorization_grant_profiles_supported` が ID-JAG のプロファイルだけであることを確かめていた検査は、ID-JAG のプロファイルを含むことを確かめる形に直しました。
全機能を有効にした apps/hono と apps/nextjs では、WAG のプロファイルも並ぶからです。

```diff lang="ts" title="tests/e2e/specs/xaa-id-jag.spec.ts（PR #304 の差分）"
-    expect(asMetadata.authorization_grant_profiles_supported).toEqual([ID_JAG_GRANT_PROFILE]);
+    expect(asMetadata.authorization_grant_profiles_supported).toContain(ID_JAG_GRANT_PROFILE);
```

CLI のテストには、機能の一覧と、`featureKeyOf()` がハイフンの後ろの数字を読むことのテストを足しました。

### 地図のフローで、WAG のケースを試せるようにする

地図のフローの想定リクエストに、WAG のケースを 7 件足しました。
ケースの目的と期待する応答は `packages/test-catalog/src/scenarios/token.ts` に、リクエストを組み立てる手順は `packages/live-op/src/scenarios/token.ts` に、同じ id で書きます。

- 引き換えが成功するケース：クライアント認証のないリクエスト（`token-wag-draft-02`）と、クライアントの資格情報を付けたリクエスト（`token-wag-draft-02-client-authenticated`）の 2 つ
- 拒否するケース：登録のない Workload Identity Provider、期限切れの WAG、`resource` のないリクエスト、方針が許可していないリソース、方針が許可していないスコープの 5 つ

ケースには、Workload Identity Provider の登録と鍵が要ります。
地図の OP は、apps/hono のアプリを環境変数で設定して動くので、apps/hono の `settings.ts` に、登録を JSON の配列で読む関数を足しました。

```ts title="apps/hono/src/settings.ts（readWagDraft02Registrations）"
export function readWagDraft02Registrations(env: Environment): WagDraft02RegistrationSetting[] {
  const encoded = env['WAG_DRAFT_02_REGISTRATIONS_JSON'];
  if (!encoded) return [];
  const registrations: unknown = JSON.parse(encoded);
  if (!Array.isArray(registrations)) {
    throw new Error('WAG_DRAFT_02_REGISTRATIONS_JSON must be a JSON array of registrations');
  }
  for (const registration of registrations as Array<Partial<WagDraft02RegistrationSetting> | null>) {
    const permissions = registration?.permissions;
    if (!isStringArray(permissions?.scopes) || !isStringArray(permissions?.resources)) {
      throw new Error(
        `WAG_DRAFT_02_REGISTRATIONS_JSON: the registration "${registration?.id ?? ''}" must have permissions with the scopes and the resources as arrays of strings`,
      );
    }
  }
  return registrations as WagDraft02RegistrationSetting[];
}
```

`app.ts` は、読んだ登録の方針を、静的な値を返す関数に直して `wagDraft02Config.registrations` に入れます。

```ts title="apps/hono/src/app.ts（applyWagDraft02）"
function applyWagDraft02(env: Environment): void {
  const registrations = readWagDraft02Registrations(env);
  if (registrations.length > 0) {
    wagDraft02Config.registrations = registrations.map(({ permissions, ...registration }) => ({
      ...registration,
      permissions: () => permissions,
    }));
  }
}
```

環境変数には関数を書けないので、この変数で書ける方針は、どの Agent にも同じスコープとリソースを許可する形（`permissions: { scopes, resources }`）だけです。
クレームを読む方針は、これまでどおりコードで書きます。
変数がなければ登録は空のままで、どの WAG も受け付けません。
方針の形が違う登録は、半分だけ読まずに、アプリを起動させません。
それ以外の登録の誤りは、コードで設定した登録と同じく、トークンエンドポイントが確かめます（方針 2）。

地図の OP（`packages/live-op/src/seed.ts`）が登録する Workload Identity Provider は、アサーションの形を定める draft-02 §5.1 の例から採りました。

> The following is a non-normative example of a JWT header and claims
> set, as the Agent in Section 6.2.1 would present it to the ticket
> tracker:
>
> — WAG draft-02 §5.1

この例のアサーションは、`iss` が `https://acme.agents.platform.example`、`scope` が `tickets:read comments:write` です。
地図の OP は、この発行者を、このリポジトリに公開したデモの鍵で登録し、この 2 つのスコープとチケットのリソースを許可します。
ケースは、その鍵で WAG に署名します。

```ts title="packages/live-op/src/seed.ts（seedWagDraft02Registrations）"
function seedWagDraft02Registrations(): WagDraft02RegistrationSetting[] {
  return [
    {
      id: 'acme-platform',
      issuer: WAG_DRAFT_02_PLATFORM,
      jwks: { keys: [publicHalf(WAG_DRAFT_02_KEY.privateJwk, WAG_DRAFT_02_KEY.kid, 'ES256') as never] },
      permissions: { scopes: ['tickets:read', 'comments:write'], resources: [WAG_DRAFT_02_RESOURCE] },
    },
  ];
}
```

デモの鍵は、地図の利用者が誰でも署名できる公開の値です。
WAG は 5 分で期限が切れるので、地図の README に、期限が切れたら準備し直すことを書きました。
apps/nextjs の設定には、この変数を足していません。
地図の OP は apps/hono だけで動くからです。
地図の OP の設計文書（`apps/map/docs/design-live-op.md`）にも、登録をこの変数で入れることを書きました。

### 関数の説明と台帳の検査が、WAG のドラフトを読めるようにする

関数の説明の `@spec` で `WAG draft-02` を名指しできるように、`.github/scripts/lint-function-docs.mjs` と `packages/cli/src/extract/functions.ts` の、仕様の名前の正規表現に `WAG draft-02` を足しました。

```diff lang="js" title=".github/scripts/lint-function-docs.mjs（PR #304 の差分の抜粋）"
-…|RFC ?\d{4}|JARM|ID-JAG draft|FAPI [\d.]+)…
+…|RFC ?\d{4}|JARM|ID-JAG draft|WAG draft-02|FAPI [\d.]+)…
```

台帳の記録が WAG のドラフトと、RFC 7523、RFC 7515 の条文を引用できるように、仕様の写し（`apps/ledger/specs/`）に 3 つのテキストを足しました。
RFC は番号から写しを引けるので、写しを置くだけで引用できます。
WAG のドラフトは、台帳が引く仕様の一覧（`apps/ledger/specs.mjs`）に、記録で書く名前と、写しと、原文のページを足しました。
台帳の検査はこの一覧から写しを引き、台帳のサイトは引用の出典を原文のページの同じ節へのリンクにします。

```diff lang="js" title="apps/ledger/specs.mjs（PR #304 の差分）"
     page: 'https://openid.net/specs/openid-financial-api-part-2-1_0.html',
     section: (number) => `rfc.section.${number}`,
   },
+  'WAG draft-02': {
+    file: 'draft-carleton-workload-authz-grant-02.txt',
+    page: 'https://www.ietf.org/archive/id/draft-carleton-workload-authz-grant-02.html',
+    section: (number) => (/^[A-Z]/.test(number) ? `appendix-${number}` : `section-${number}`),
+  },
 };
```

写しの出典と、ドラフトの写しの扱いは、`apps/ledger/specs/README.md` に書きました。
ドラフトは版ごとに別の仕様として置き、新しい版が出ても、古い版の写しは書き換えません。

### リリース

cli は minor、experimental は patch の changeset で出します。
experimental のバージョンは、変更の内容によらず patch で上げる決まりです（`RELEASE.md`）。
core は変えていません。

```md title=".changeset/experimental-wag-draft-02.md（抜粋）"
---
'@maronn-openid-connect/experimental': patch
---

`@maronn-openid-connect/experimental/wag-draft-02` を追加した。
Workload Authorization Grant（draft-carleton-workload-authz-grant-02、IETF の個人ドラフトの第 2 版）の、認可サーバーの役割の検証である。
CLI の `--enable wag-draft-02` が生成するトークンエンドポイントのステップが使う。
```

cli の changeset（`.changeset/cli-wag-draft-02.md`）には、機能の追加と、`featureKeyOf()` がハイフンの後ろの数字も読むようになったことを書きました。

## 検討事項

この方針の下にケースはありません。
テスト、地図のケース、検査の道具の直しは、方針 1 から 6 のケースが決めた振る舞いを確かめるだけで、OP の振る舞いを新しく決めないからです。
`WAG_DRAFT_02_REGISTRATIONS_JSON` は、apps/hono のアプリの設定で、生成コードの OP の振る舞いは変えません。
確かめた範囲、地図の設定、リリースの出し方に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
テストの範囲、地図のケースと設定、リリースの出し方は、相談せずに決めました。
地図のフローで WAG のケースを試せるようにしたのは、人の依頼を受けてのことです。

## 経緯

- PR #304 で、テスト、仕様の写し、検査の道具の直し、changeset を足した。
- 同じ PR で、人の依頼を受けて、地図のフローの WAG のケース 7 件と、apps/hono の `WAG_DRAFT_02_REGISTRATIONS_JSON` を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 14 から 16、18 から、このページを書き起こした。実装は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、テストと地図の登録が例として従う WAG draft-02 §6.2.1 と §5.1 の原文を足した。仕様の写しの名前を引く場所が、台帳の検査の `SPEC_FILES` から `apps/ledger/specs.mjs` の `SPECS` に移ったので、WAG のドラフトをそこへ足し直し、差分を差し替えた。RFC 7515 の写しを足した。
