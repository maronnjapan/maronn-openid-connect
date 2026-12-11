---
title: "Workload Authorization Grant（draft-02）を実験的な機能として受け付ける"
description: プラットフォームの Workload Identity Provider が署名した Workload Authorization Grant を、jwt-bearer グラントで受け付けてアクセストークンを発行する実験的な機能を足した対応の、全体と実装の計画。
status: implemented
started: 2026-12-10
prs: [304]
---

## したこと

Workload Authorization Grant（WAG、`draft-carleton-workload-authz-grant-02`）の認可サーバーの役割を、実験的な機能 `wag-draft-02` として足しました。`maronn-oidc generate <framework> --enable wag-draft-02` で生成した OP のトークンエンドポイントは、信頼するように登録した Workload Identity Provider が署名したアサーション（`typ` が `oauth-wag+jwt` の JWT）を `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer` で受け付け、その Agent のアクセストークンを発行します。

Agent ごとのクライアントの登録は要りません。管理者が Workload Identity Provider を一度登録すれば、その発行者が名指しした Agent は、初めてのアサーションでアクセストークンを得ます。何を許可するかは、登録ごとの方針（`permissions`）が、アサーションのクレームから決めます。

地図のフローでは、地図の OP に登録したデモの Workload Identity Provider の WAG で、引き換えと、拒否される場合を試せます。

仕様は IETF の個人ドラフトの第 2 版で、変わりうるものです。機能、パッケージの入口、関数、設定の名前のすべてに `wag-draft-02`（`WagDraft02`）を入れ、どの版に従っているかが名前から分かるようにしています。既定では無効で、登録の一覧も空です。

## 背景

Agent を動かすプラットフォームは、一つの利用者の環境に多くの Agent を作っては消します。Agent を一つずつ認可サーバーに登録するのは現実的でなく、実際には一つの資格情報を共有することになり、どの Agent が何をしたかを追えなくなります。WAG は、プラットフォームの Workload Identity Provider が Agent を一つ名指しした JWT を発行し、認可サーバーはその発行者を一度だけ信頼すればよい、という形でこれを解きます。

ドラフトは 2026 年 11 月に出たばかりで、試せる実装がまだ少ないので、このライブラリの方針（新しい仕様を早く動く形にする）に沿って、認可サーバーの役割を実験的な機能として足します。Workload Identity Provider、Agent、リソースサーバーの役割は、この OP の外にあります。

## 実装の計画

1. **experimental パッケージに `wag-draft-02` を足す。** `packages/experimental/src/wag-draft-02/` に、WAG の検証の関数を置き、`@maronn-openid-connect/experimental/wag-draft-02` で公開します。関数は、リクエストのパラメータの解析、アサーションの復号、登録の照合、署名の検証、クレームの検証、方針によるリソースとスコープの決定、有効期間の決定、Agent を表す値の組み立てに分け、生成コードのステップが一つずつ順に呼びます。client_credentials のステップと同じ形で、利用者が検証を一つずつ差し替えられます。ID-JAG の引き換え（`processIdJagRedemptionRequest()`）のように一つの関数にまとめる形は採りません。鍵の取得（ネットワーク）を、登録の照合と署名の検証の間に挟む必要があるからです。ID-JAG のモジュールとは、定数も関数も共有しません。どちらも実験的で、別々に変わるからです。
2. **機能 `wag-draft-02` を apps/hono と apps/nextjs に足す。** `features/wag-draft-02/` に、`feature.ts`（受け付けるグラントとメタデータ）、`config.ts`（登録の一覧と鍵の取得）、`redemption.ts`（WAG の引き換えの全体を持つ `redeemPresentedWagDraft02()` と、リクエストを読んで振り分ける `readWagDraft02Request()`）、`steps/dispatch-wag-draft-02.ts` と `steps/dispatch-authenticated-wag-draft-02.ts`（トークンエンドポイントの二つのステップ `redeemWagDraft02()` と `redeemAuthenticatedWagDraft02()`）を置きます。二つのステップは、同じ `redeemPresentedWagDraft02()` を呼びます。これらのファイルは、二つのアプリで同じ内容です。
3. **WAG のブロックを、クライアント認証の前と後に置く。** トークンエンドポイントの `[dispatch-wag-draft-02]` のブロックは、`[parse-request]` の直後、`[authenticate-client]` より前に置きます。クライアント認証の後にしか置かないと、Agent ごとのクライアントの登録を求めることになるからです。このブロックは、クライアントの資格情報を送ったリクエストには応答しません。そのリクエストは `[authenticate-client]` が検証し、そのすぐ後に置く `[dispatch-authenticated-wag-draft-02]` のブロックが WAG を引き換えます。はじめは、前のブロックの中から `authenticateTokenClient()` を呼んで検証する形にしていました。クライアントの認証を二つのブロックが行うことになり、地図が、認証の失敗を `[authenticate-client]` ではなく WAG のブロックのものとして読んだので、認証は `[authenticate-client]` だけが行う形に直しました。二つ目のブロックは `[verify-dpop-proof]` と `[validate-grant-type]` より前にあるので、DPoP proof を検証せず、クライアントが登録したグラントタイプも確かめません。`dpop` の機能があり、リクエストが `DPoP` ヘッダーとクライアントの資格情報の両方を送ったときは、`[authenticate-client]` より前にある `[require-dpop-nonce]` のブロックが、ヘッダーの形と nonce を確かめます。振る舞いは、ケース [クライアント認証のない WAG のトークンリクエスト](./request-without-client-authentication/) に記録しました。
4. **jwt-bearer を `typ` で振り分ける。** `redeemPresentedWagDraft02()` は、署名を確かめる前のヘッダーの `typ` を読み、`oauth-wag+jwt` のアサーションだけを処理します。ほかの `typ` は、有効な機能（`features/enabled.ts`）の中に jwt-bearer を受けるほかの機能があれば次のブロックへ渡し、なければ拒否します。`id-jag` の機能が `token-exchange` の有無を読むのと同じ読み方です。ケース [typ が oauth-wag+jwt でない jwt-bearer のアサーション](./jwt-bearer-routing/) で、案 A に合意しています。
5. **登録を照合する。** 設定の `wagDraft02Config.registrations` の一つひとつが、`id`、`issuer`、鍵（`jwks` か `jwksUri`）、任意の `tenant`（クレームの名前と値）、方針 `permissions` を持ちます。experimental の `validateWagDraft02Registrations()` が一覧を検査し、`matchWagDraft02Registration()` が一致する登録を返します。開発用に、設定の `allowInsecureIssuers` を true にすると `http` の `issuer` と `jwksUri` を許します（既定は false）。ケース [アサーションに一致する Workload Identity Provider の登録がないとき](./registration-match/) に記録しました。
6. **署名を、一致した登録の鍵でだけ検証する。** `config.ts` の `resolveWagDraft02IssuerKeys()` が、登録の `jwks` か、`jwksUri` から取得した JWK Set を返し、experimental の `verifyWagDraft02Signature()` が core の `importJwkForJwsVerification()` で検証します。取得には、`id-jag` の機能と同じく、実行環境の `fetch` をそのまま使い、取得した JWK Set は URL ごとに 300 秒キャッシュします。`OidcProviderOptions.outboundFetch` は通しません。取りに行く URL は設定の `jwksUri` だけで、リクエストの値からは決まらないからです。ケース [アサーションの署名を検証する鍵](./signature-keys/) に記録しました。
7. **クレームを検証する。** experimental の `validateWagDraft02Claims()` が、必須のクレーム、`aud`、時刻を確かめます。ケース [必須のクレームが欠けた、または期限の切れたアサーション](./required-claims/) と、[アサーションの aud がトークンエンドポイントの URL のとき](./assertion-audience/)（案 B に合意）に記録しました。
8. **方針でリソースとスコープを決める。** 登録の `permissions` は、アサーションのクレームを受け取り、その Agent に許可するリソースとスコープを返す関数です。§6.2 の例のように、`roles` のようなクレームから権限を決められます。experimental の `resolveWagDraft02Resource()` と `resolveWagDraft02Scope()` が、リクエストを方針と照らします。静的な一覧と関数の二通りの設定を持つ形は採りません。関数一つで両方を書けるからです。`permissions` には `nickname` を取り除いたクレームを渡します。ケース [resource パラメータのないトークンリクエスト](./request-without-resource/)（案 A）、[登録の方針が許可していない scope を求められたとき](./scope-not-permitted/)（案 A）、[アサーションに nickname があるとき](./nickname/) に記録しました。
9. **アクセストークンを発行する。** `redeemPresentedWagDraft02()` は、core の `buildAccessTokenPayload()` と発行の関数で、ほかのグラントと同じ形式（設定の `accessTokenFormat`）のアクセストークンを発行し、レコードを保存します。ケース [アクセストークンで Agent を表す値](./agent-subject/)（案 A）、[WAG で発行するアクセストークンの有効期間](./access-token-lifetime/)（案 A）、[WAG のトークンレスポンスにリフレッシュトークンを含めない](./no-refresh-token/) に記録しました。
10. **`jti` は覚えない。** ケース [同じアサーションがもう一度提示されたとき](./assertion-presented-again/) で、実装の少ない案 B に合意しています。
11. **エラーに、誰が対処すべきかを書く。** experimental の `WagDraft02Error` が、エラーコードと、対処すべき側（管理者かプラットフォーム）を持ち、対処すべき側で始まる `error_description` を組み立てます。`redeemPresentedWagDraft02()` は、設定の `errorUris` に対処すべき側のリンクがあれば、`error_uri` に入れます。ケース [WAG のトークンリクエストが失敗したときの説明](./error-responses/)（案 A）に記録しました。
12. **メタデータに載せる。** `feature.ts` の `token.grants` と `discovery` で、jwt-bearer とプロファイルの値を載せます。ケース [WAG に対応する OP のメタデータ](./metadata/) に記録しました。
13. **CLI に機能を足す。** `packages/cli/src/registry.ts` に、実験的な機能 `wag-draft-02`（`OidcFeatureConfig.wagDraft02`、既定は無効）を足します。四つのフレームワークと二つのランタイムで生成できます。feature-id を設定のキーに直す変換（`featureKeyOf()` と、地図・テストの一覧にある同じ変換の計 5 か所）は、ハイフンの後ろの英字だけを読んでいたので、`wag-draft-02` を `wagDraft-02` にしていました。数字も読むように直し、`wagDraft02` になるようにします。これまでの feature-id の変換結果は変わりません。サンプル（`samples/`）は再生成しますが、`wag-draft-02` は有効にしません。サンプルのメタデータは OIDF Conformance Suite の実行の前提になっているからです。
14. **`@spec` で `WAG draft-02` を名指しできるようにする。** `.github/scripts/lint-function-docs.mjs` と `packages/cli/src/extract/functions.ts` の、仕様の名前の正規表現に `WAG draft-02` を足します。
15. **台帳の検査が、WAG のドラフトと RFC 7523 の引用も確かめるようにする。** 仕様の写しに二つのテキストを足し、`lint-ledger` の `SPEC_FILES` に `WAG draft-02` を足します。
16. **テストと地図のケースを足す。** experimental の関数ごとのテスト、apps/hono の機能・設定・引き換え・二つのステップのテスト、Hono のトークンエンドポイントと Next.js の `POST /token` のテスト（`apps/nextjs/src/app/token/route.test.ts` を新しく足します）、CLI の機能の一覧と feature-id の変換のテストを足します。E2E（Playwright）と BDD のシナリオは足しません。WAG にはブラウザの画面がなく、リクエストからレスポンスまでをエンドポイントのテストで確かめられるからです。テストが共有する登録とアサーションの組み立ては、`apps/hono/src/test-support/wag-draft-02.ts` に置きます。既存の E2E のうち、`authorization_grant_profiles_supported` が ID-JAG のプロファイルだけであることを確かめていた検査（`tests/e2e/specs/xaa-id-jag.spec.ts`）は、ID-JAG のプロファイルを含むことを確かめる形に直します。全機能を有効にした apps/hono と apps/nextjs では、WAG のプロファイルも並ぶからです。地図のフローの想定リクエスト（`packages/test-catalog` と `packages/live-op` の `scenarios/token.ts`）には、WAG のケースを 7 件足します。引き換えが成功するケースを、クライアント認証のないリクエストとクライアントの資格情報を付けたリクエストの二つ、拒否するケースを、登録のない Workload Identity Provider、期限切れの WAG、`resource` のないリクエスト、方針が許可していないリソースとスコープの五つです。ケースには Workload Identity Provider の登録と鍵が要ります。地図の OP は apps/hono を環境変数で設定して動くので、apps/hono の `settings.ts` に、登録を JSON の配列で読む `WAG_DRAFT_02_REGISTRATIONS_JSON` を足し、`app.ts` がそれを `wagDraft02Config.registrations` に入れます。環境変数には関数を書けないので、この変数で書ける方針は、どの Agent にも同じスコープとリソースを許可する形（`permissions: { scopes, resources }`）だけです。クレームを読む方針は、これまでどおりコードで書きます。地図の OP（`packages/live-op/src/seed.ts`）は、§5.1 の例の Workload Identity Provider（`https://acme.agents.platform.example`）を、このリポジトリに公開したデモの鍵で登録し、ケースはその鍵で WAG に署名します。apps/nextjs の設定には、この変数を足しません。地図の OP は apps/hono だけで動くからです。地図の README と地図の OP の設計文書にも、WAG のケースと登録を書きます。
17. **ドキュメントを足す。** `docs/library-document` の実験的な機能に `wag-draft-02` のページを足し、機能の一覧とサイドバーに挙げます。experimental の README の機能の表にも挙げます。
18. **リリース。** cli は minor、experimental は patch の changeset で出します。experimental のバージョンは、変更の内容によらず patch で上げる決まりです（`RELEASE.md`）。core は変えません。
19. **しないこと。**
    - 発行者のメタデータ（RFC 8414、OIDC Discovery）から `jwks_uri` を探すことはしません。§6.1 が挙げる三つの渡し方のうち、直接書いた JWK Set と JWK Set の URL の二つで登録できるからです。
    - アクセストークンを DPoP の鍵に束縛しません。`dpop` の機能を一緒に有効にしても、WAG で発行するトークンは Bearer です。所持の証明は、ドラフトの未決の課題（§9）です。
    - 登録ごとの Agent の数の上限（§10）は持ちません。OP が Agent ごとに持つ状態は、期限のあるアクセストークンのレコードだけだからです。
    - Workload Authorization Grant の発行（Workload Identity Provider の役割、`urn:ietf:params:oauth:token-type:wag`）は実装しません。
    - `aud_tenant` クレームは読みません。§6.3 が求めていないからです。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録とケースの記録を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR で、人の依頼を受けて、地図のフローで WAG のケースを試せるようにした（計画の 16）。地図の OP が Workload Identity Provider を登録できるよう、apps/hono に `WAG_DRAFT_02_REGISTRATIONS_JSON` を足した。
