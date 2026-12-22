---
title: RP-Initiated Logout
description: RP からの遷移で OP のブラウザセッションを終了する OpenID Connect RP-Initiated Logout 1.0 の設定と使い方。
---

この機能は既定では無効です。
`--enable rp-initiated-logout` で、CLI が実装を `features/rp-initiated-logout/`（Next.js は `_oidc-provider/features/rp-initiated-logout/`）に生成します。

## 概要

この OP はログインと同意を実装していますが、既定の生成物にはログアウトの経路がありません。
RP 側でログアウトしても OP のブラウザセッションは残り続け、次の認可リクエストは再認証なしで通ります。

RP-Initiated Logout 1.0 は、RP がユーザーエージェントを OP へ遷移させてセッションを終了させる **end_session_endpoint** を定義します。
`--enable rp-initiated-logout` で生成した OP は `GET|POST /logout` を提供し、discovery に `end_session_endpoint` を公表します。

```text
GET /logout?id_token_hint=eyJ...&post_logout_redirect_uri=https%3A%2F%2Frp.example%2Floggedout&state=af0ifjsldkj
Cookie: session_id=abc123

HTTP/1.1 302 Found
Location: https://rp.example/loggedout?state=af0ifjsldkj
Set-Cookie: session_id=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0
```

有効な `id_token_hint` が現在のセッションの End-User を指し、`post_logout_redirect_uri` を送らないか、送った値が登録値と一致する場合だけ、この例のように即座にログアウトします。
それ以外の要求（ヒントなし、検証に通らないヒント、別ユーザーのセッション、登録値と一致しない `post_logout_redirect_uri`）は、すべて確認画面に落ちます。
ヒントで End-User を確かめられない要求に仕様が確認を要求する（§2 MUST）のは、確認なしのログアウトエンドポイントが「リンクを踏ませるだけで被害者のセッションを終了させる」DoS の道具になるためです（§6）。

## 対応仕様

- [OpenID Connect RP-Initiated Logout 1.0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)（Final, 2022-09-12）

次はスコープ外です。

- Session Management 1.0（`check_session_iframe` / `session_state`）。別の機能 [`session-management`](../session-management/) が実装します
- Front-Channel Logout 1.0。別の機能 [`frontchannel-logout`](../frontchannel-logout/) が実装します
- Back-Channel Logout 1.0。別の機能 [`backchannel-logout`](../backchannel-logout/) が実装します。この機能だけを有効にした OP は、ID トークンに `sid` を入れません
- 期限切れ `id_token_hint` の受理（§2 の SHOULD。後述）

## ユースケース

- SSO 構成の PoC で、RP のログアウトボタンから OP セッション終了までの全周を検証する
- `post_logout_redirect_uri` の登録運用と完全一致検証の挙動（未登録 URI・部分一致・クエリ差分で何が起きるか）を確認する
- ログアウト後の `prompt=none` の失敗（`login_required`）や online refresh token の失効など、セッション終了の波及を検証する

## 前提条件

追加の前提はありません。
ログアウトが使うセッション基盤（`session_id` Cookie と browser session store）とヒント検証用の JWKS プロバイダは、どのビルドでも常に生成されます。

## 有効化

```bash
maronn-oidc generate hono --enable rp-initiated-logout
pnpm add hono
```

有効にすると、`/logout`（GET / POST）と確認画面の承認先 `/logout/approve`（POST）が生成され、discovery に `end_session_endpoint` が公表されます。
有効にしない場合、生成コードは従来と変わらず、`/logout` は存在しません（404）。

## 設定

リダイレクトを許す戻り先は、クライアントメタデータ `post_logout_redirect_uris`（RP-Initiated Logout 1.0 §3.1）として**クライアントごとに**登録します。
クライアントの登録（`registerClient()`、生成されたアプリの `OIDC_CLIENTS_JSON`）では、`postLogoutRedirectUris` に書きます。

```typescript
await registerClient(db, {
  clientId: 'my-client',
  redirectUris: ['https://rp.example/callback'],
  postLogoutRedirectUris: ['https://rp.example/loggedout'],
});
```

`--enable dynamic-client-registration` も有効にした OP では、`POST /register` のメタデータに `post_logout_redirect_uris` を入れて登録できます。
値は絶対 URI の配列で、`redirect_uris` と同じ規則（フラグメントなし、危険なスキームなし、`http` はループバックのホストだけ）を満たさない値は `400 invalid_client_metadata` で拒否され、登録した値は 201 の応答で返ります。

これは authorize の `redirect_uris` とは別のメタデータです。
登録しないクライアントのログアウトは、どれもリダイレクトされません（fail-closed）。

## 生成されるもの

Hono / Express / Fastify では、この機能のコードはすべて `features/rp-initiated-logout/` にあります。

| ファイル | 内容 |
|---|---|
| `features/rp-initiated-logout/end-session-request.ts` | end_session リクエストのパラメーターを読む `parseEndSessionRequest()` と、ヒントの payload から期待 `aud` を取り出す `extractIdTokenHintAudience()` |
| `features/rp-initiated-logout/decision.ts` | 確認画面を出すかと、ヒントで確かめたクライアントを決める `decideLogoutFlow()` |
| `features/rp-initiated-logout/redirect.ts` | 登録値と完全一致した `post_logout_redirect_uri` に `state` を付けて返す `resolvePostLogoutRedirect()` |
| `features/rp-initiated-logout/endpoints/logout/steps/` | `processEndSessionRequest()`（end_session リクエストの検証と、確認画面を出すか直接ログアウトするかの判断）・`approveLogout()`（確認後のセッション破棄）。Response は作らない |
| `features/rp-initiated-logout/endpoints/logout/page.tsx` | `GET\|POST /logout` と `POST /logout/approve` のルート。確認画面・完了画面の描画、RP へのリダイレクト、Cookie の付与（UI カスタマイズはここ） |
| `features/rp-initiated-logout/config.ts` | クライアントメタデータ `postLogoutRedirectUris` の型（`RegisteredClient` の拡張） |
| `features/rp-initiated-logout/client-metadata.ts` | クライアントが登録した戻り先を読む `postLogoutRedirectUrisOf()`（`POST /register` で登録したクライアントの `post_logout_redirect_uris` も読む） |
| `features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts` | `POST /register` の `post_logout_redirect_uris` を検証して登録するステップ（動的クライアント登録が有効なときだけ呼ばれる） |
| `features/rp-initiated-logout/cookies.ts` | 確認画面の CSRF cookie ヘルパー（セッション Cookie の破棄には、共通の `cookies.ts` の `buildClearedSessionCookie()` を使う） |
| `features/rp-initiated-logout/views.tsx` | 確認画面 `logoutConfirmationPage`、完了画面 `logoutCompletedPage`、RP のログアウトの URI を iframe で開く画面 `logoutNotificationPage`（`views` オプションで差し替え可能） |
| `features/rp-initiated-logout/redirect-script.ts` | `logoutNotificationPage` が戻り先へ移るためのスクリプト |
| `features/rp-initiated-logout/feature.ts` | `/logout` のルートと `end_session_endpoint` メタデータ |

Next.js では、`(rp-initiated-logout)/logout/route.ts` と `(rp-initiated-logout)/logout/approve/route.ts` がルートを登録し、エンドポイントの処理と描画（`endpoints/logout/pages.ts` と `screens.ts`）、判定の関数（`end-session-request.ts`、`decision.ts`、`redirect.ts`）、ステップ、メタデータの型、Cookie のヘルパーは `_oidc-provider/features/rp-initiated-logout/` にあります。

ログアウトしたセッションは、共通の `session-end.ts` の `endBrowserSession()` が削除し、ほかの機能（`session.ended` を持つ機能）に渡します。
機能がフロントチャネルのログアウトの URI を返したときは、リダイレクトと完了画面の代わりに `logoutNotificationPage` が出ます。
この画面は URI ごとに見えない iframe を置き、リダイレクト先があれば、ページを読み終えてから（遅くとも 5 秒後に）スクリプトでそこへ移ります。
スクリプトが動かないブラウザには、リダイレクト先へのリンクを出します。
この画面のレスポンスには `Referrer-Policy: no-referrer` が付きます。画面の URL が含む `id_token_hint` を、iframe で開くほかの RP や戻り先へ `Referer` で渡さないためです。Hono の雛形では、`views` オプションで画面を差し替えても、このヘッダーは付きます。

## 判定規則

リクエストは次の順で解釈されます。

1. **クライアントの特定**：ヒント検証に使う期待 `aud` は、`client_id` パラメータがあればその値、なければヒント payload の `aud`（文字列ならその値、配列なら `azp`、`azp` がなく要素が 1 つならその要素）。特定できなければヒントは無効
2. **ヒントの検証**：core の `validateIdTokenHint` が署名・`iss`・`aud`・`exp` を検証。失敗はすべて「ヒントなし」と同じ扱いで、理由は応答に出ません
3. **即時ログアウト**：ヒントが有効で、現在のブラウザセッションが存在し、ヒントの `sub` がセッションの subject と一致し、`post_logout_redirect_uri` が送られていないか登録値と完全一致する（規則 6）場合のみ
4. **確認画面**：それ以外のすべて。承認の POST があって初めてセッションが消えます
5. **リダイレクト**：ヒントが有効で、`post_logout_redirect_uri` が登録値と**完全一致**（文字列比較）した場合のみ。`state` はそのままクエリで返ります。確認画面を経由した場合も、承認後に同じ条件でリダイレクトされます
6. **リダイレクトできない戻り先**：送られた `post_logout_redirect_uri` が登録値と一致しない（未登録の URI、登録値にクエリを足した URI など）ときは、現在のセッションの End-User を指す有効なヒントがあっても確認画面を出します。承認するとログアウトして完了画面を出し、その URI へはリダイレクトしません（§3 は登録していない URI へのリダイレクトを禁じ、§4 はエラーを出すか、ログアウトするかを尋ねるかを OP に任せています）

### 有効なヒントで確認画面を省く設計判断

仕様の §2 は確認を「ヒントがない、または現在のセッションのものでない場合」に要求し、有効なヒントがある場合の確認は SHOULD（省略可）です。
この実装は、RP のログアウト操作が End-User 自身の操作であり、有効なヒントは RP がその End-User にトークンを発行された当人であることを示す、という判定で確認を省きます（`post_logout_redirect_uri` が登録値と一致しないときは、判定規則の 6 のとおり省きません）。
Keycloak など主要実装も同じ省略をしており、確認の要否を変える構成値は持ちません。

### 期限切れヒントは受理しない

仕様は「RP に現在または最近のセッションがあれば `exp` を過ぎた ID Token も受理すべき（SHOULD）」としますが、この実装は期限切れヒントを無効なヒントとして扱い、確認画面の経路に落とします。
core の `validateIdTokenHint` が `exp` 超過を拒否するためで、確認を経ればログアウト自体は完了できます（安全側の不採用）。

## API 利用例

生成コードが使う判定ロジックは、HTTP にもストアにも触れない純関数として、生成された `features/rp-initiated-logout/` にあります。
ルートを書き換えるときも、この関数群に判定を寄せたまま入出力だけ差し替えられます。
生成先を `./oidc-provider` とした例です。

```typescript
import {
  parseEndSessionRequest,
  extractIdTokenHintAudience,
} from './oidc-provider/features/rp-initiated-logout/end-session-request.js';
import { decideLogoutFlow } from './oidc-provider/features/rp-initiated-logout/decision.js';
import { resolvePostLogoutRedirect } from './oidc-provider/features/rp-initiated-logout/redirect.js';

const request = parseEndSessionRequest(new URL(req.url).searchParams);
const expectedAudience =
  request.clientId ?? extractIdTokenHintAudience(request.idTokenHint ?? '');
// verifiedHint は core の validateIdTokenHint の戻り値（失敗時は null）
const decision = decideLogoutFlow({
  verifiedHint,
  expectedAudience,
  clientIdParam: request.clientId,
  sessionSubject: session?.subject ?? null,
});
const redirectTo = resolvePostLogoutRedirect({
  postLogoutRedirectUri: request.postLogoutRedirectUri,
  state: request.state,
  verifiedClientId: decision.verifiedClientId,
  registeredUris: registered,
});
// 送られた post_logout_redirect_uri がリダイレクト先にならないときは、ヒントが有効でも確認画面を出す（判定規則の 6）
const requiresConfirmation =
  decision.requiresConfirmation || (request.postLogoutRedirectUri !== undefined && redirectTo === null);
```

## エラー処理

| 状況 | 応答 |
|---|---|
| ヒントなし・無効・`client_id` 不一致・セッション不一致 | `200 OK` 確認画面（理由は表示しません） |
| `post_logout_redirect_uri` が登録値と不一致 | `200 OK` 確認画面。承認すると完了画面（`state` はどこにも出ません） |
| 即時ログアウトで `post_logout_redirect_uri` 未指定 | `200 OK` 完了画面 |
| `/logout/approve` の CSRF 検証失敗 | `400 Bad Request`（何も削除しません） |

ログアウトエンドポイントはユーザーエージェントが直接開く画面なので、OAuth 形式のエラー JSON（`error` / `error_description`）を返す経路はありません。

## セキュリティ上の注意

### 確認画面の承認は cookie とトークンの対で守られる

確認画面を描画するとき、OP は乱数シークレットを発行し、HttpOnly cookie とフォームの hidden `csrf_token` の両方でそのブラウザへ渡します。
`/logout/approve` は両者が同じシークレットを提示したときだけ動きます。
攻撃者は自分のブラウザで有効な対を取得できますが、その cookie を被害者のブラウザに設定できないため、クロスサイトの偽造 POST は照合で落ちます。
どちらか一方だけでは承認されません。

この cookie は、描画時に確定したリダイレクト先も運びます。
`id_token_hint` やリダイレクト先パラメータが HTML のフォームに書き戻されることはありません。

### そのほかの論点

- **オープンリダイレクト**：リダイレクトは検証済みクライアントの登録値と完全一致した場合だけです。正規化・前方一致・クエリ無視はしません
- **セッション存在のオラクル**：確認画面と完了画面の文言は、セッションの有無や失敗理由で変わりません
- **`state` の反射**：`state` は解釈されず、URL API のクエリ付加でのみ出力されます（URL エンコードを通ります）。画面には出ません
- **盗まれた ID Token**：被害者の有効な ID Token を持つ攻撃者が被害者のブラウザにログアウトリンクを踏ませると、即時ログアウトが成立します。これは、有効なヒントの提示をログアウト権限の証拠とする仕様の信頼モデルから生じる結果で、この実装はそのまま受け入れています（ID Token が盗まれた時点で、ログアウト強要より重大な被害が既に成立しています）

## トークン失効との境界

ログアウトが消すのは OP のブラウザセッションだけです。

- **online refresh token**（`offline_access` なしで発行されたもの）は、セッション消滅により次の利用が `invalid_grant` になります。これは core の既存の仕組みによる結果で、この機能がトークンを失効させるのではありません
- **offline refresh token とアクセストークン**は有効なまま残ります。失効させたい場合は revocation エンドポイント（RFC 7009）を使ってください

## 既知の制約

- この機能だけでは、他 RP へログアウトを伝えません。ログアウトするのはこの OP のセッションだけです。Back-Channel Logout で伝えるときは `--enable backchannel-logout` を、Front-Channel Logout で伝えるときは `--enable frontchannel-logout` を、Session Management の iframe で RP に知らせるときは `--enable session-management` も指定します
- 期限切れ `id_token_hint` の受理（SHOULD）は実装していません
- `logout_hint` と `ui_locales` は受理しますが動作を変えません
- エンドポイントのパス（`/logout` / `/logout/approve`）は固定です

## core 機能との違い

| 機能 | 対象 | 消えるもの |
|---|---|---|
| `prompt=login` | 再認証の強制 | 何も消えません（セッションは残ります） |
| revocation（RFC 7009） | トークン単位の失効 | 指定したトークンとその家系 |
| RP-Initiated Logout | セッション単位の終了 | ブラウザセッション（と、その結果として online refresh token の有効性） |

## トラブルシューティング

- **登録した URI に戻らず確認画面が出る**：クライアントの `postLogoutRedirectUris`（`POST /register` で登録したクライアントは `post_logout_redirect_uris`）の値とリクエストの `post_logout_redirect_uri` が文字列として完全一致しているか確認してください。末尾スラッシュやクエリの差分も不一致です
- **有効なはずのヒントで確認画面が出る**：ヒントの `exp` が切れていないか、`aud` が意図したクライアントか、`client_id` パラメータとヒントの `aud` が一致しているかを確認してください。理由は応答に出ない設計です
- **確認画面の承認が 400 になる**：確認画面の描画から時間が経つと CSRF cookie（10 分）が失効します。`/logout` を開き直してください

## 参考資料

- [OpenID Connect RP-Initiated Logout 1.0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
- [RFC 6749 §10.15: Open Redirectors](https://www.rfc-editor.org/rfc/rfc6749#section-10.15)
