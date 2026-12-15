---
title: "ログアウトのプロファイルごとに機能を分ける"
description: CLI で OP を生成するときに、Session Management、Front-Channel Logout、Back-Channel Logout をどの単位の機能として選ばせ、どの機能を前提にするか。
status: implemented
assessment: needs-choice
specs:
  - OIDC Session Management 1.0 §1
  - OIDC Front-Channel Logout 1.0 §1
  - OIDC Back-Channel Logout 1.0 §1
  - OIDC RP-Initiated Logout 1.0 §1
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Back-Channel Logout 1.0 §2.3
focus: [ discovery, check, frontchannel, backchannel ]
tests:
  - 'packages/cli/src/__tests__/features.test.ts › EXTENSION_FEATURES › should list the extension features in a stable order'
  - 'packages/cli/src/__tests__/features.test.ts › DEFAULT_FEATURES › should enable every stable feature and disable every optional feature by default'
  - 'packages/cli/src/__tests__/features.test.ts › resolveFeatures › enable › should enable every experimental and extension feature named in enable'
  - 'packages/cli/src/__tests__/features.test.ts › resolveFeatures › validation errors › should reject backchannel-logout without rp-initiated-logout, and accept the two together'
  - 'packages/cli/src/__tests__/features.test.ts › resolveFeatures › validation errors › should reject frontchannel-logout without rp-initiated-logout, and accept the two together'
  - 'packages/cli/src/__tests__/features.test.ts › resolveFeatures › validation errors › should reject session-management without rp-initiated-logout, and accept the two together'
  - 'packages/cli/src/__tests__/cli.test.ts › run › should error on an unknown feature name'
  - 'packages/cli/src/__tests__/cli.test.ts › run › --enable backchannel-logout, frontchannel-logout and session-management › should generate features/%s/ alone and list %s in features/enabled.ts with rp-initiated-logout'
  - 'packages/cli/src/__tests__/cli.test.ts › run › --enable backchannel-logout, frontchannel-logout and session-management › should generate _oidc-provider/features/%s/ alone and list %s in features/enabled.ts with rp-initiated-logout for Next.js'
  - 'packages/cli/src/__tests__/cli.test.ts › run › --enable backchannel-logout, frontchannel-logout and session-management › should generate the Route Handlers of the check_session_iframe in the (session-management) route group for Next.js'
  - 'packages/cli/src/__tests__/cli.test.ts › run › --enable backchannel-logout, frontchannel-logout and session-management › should generate none of them, and list none of them, with rp-initiated-logout alone'
  - 'packages/cli/src/__tests__/cli.test.ts › run › --enable backchannel-logout, frontchannel-logout and session-management › should generate none of them, and no (session-management) route group, with rp-initiated-logout alone for Next.js'
  - 'packages/cli/src/__tests__/flow-catalog.test.ts › buildOpFlow › endpoints › should add one box per experimental and extension endpoint when every feature is enabled'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › identifiesSessionsOf › should be true when one of the features identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › identifiesSessionsOf › should be false when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should be the backchannel-logout feature, with discovery and the session hooks only'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should be the frontchannel-logout feature, with discovery and the session hooks only'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should be the session-management feature, with its route, discovery and the session hooks'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should not have the provider identify the browser sessions to the clients'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › identifiesSessionsOf › should be true when one of the features identifies the browser sessions'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › identifiesSessionsOf › should be false when no feature identifies the browser sessions'
  - 'apps/nextjs/src/app/_oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should have the provider identify the browser sessions to the clients'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/feature.test.ts › sessionManagement › should not have the provider identify the browser sessions to the clients'
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

Session Management、Front-Channel Logout、Back-Channel Logout の 3 つの仕様を、CLI でどの単位の機能として選べるようにするかを決めたページです。
3 つの仕様は、どれも、ほかのログアウトの仕様と別に使っても、組み合わせて使ってもよいと書いています。
そのため、機能をいくつに分けるかと、どの機能を前提にするかは、OP の側で選ぶことになります。
読むと、4 つの案を比べて人が選んだ分け方と、その理由が分かります。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 1 として尋ね、人が案 A を選びました。
`backchannel-logout`、`frontchannel-logout`、`session-management` の 3 つの機能に分け、3 つとも `rp-initiated-logout` を前提にする案で、そのとおりに実装しました。
会話で示したのは案 A と、1 つの機能にまとめる案 B で、案 C と案 D は、比べるためにこの記録で足した案です。
このケースで、人に判断してほしいことは残っていません。

機能の段と処理の置き場所は、後にケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../feature-placement/) で変えました。
合意したときは、3 つを実験的な機能にし、処理を `@maronn-openid-connect/experimental` に置く形でした。
人が、experimental にする意義が分からないと返したので、そのケースで尋ね、人が選んだ案 A に合わせて、`rp-initiated-logout` も含めた 4 つの機能を拡張機能にしました。
機能の分け方と、3 つとも `rp-initiated-logout` を前提にすることは変えていません。

`session-management` の機能を足すかは、問い 9 の答えで決まることになっていました。
問い 9 は、ケース [OP のブラウザ状態の置き場所](../../session-management/browser-state-cookie/) で尋ねた問いです。
2026-12-15 に人が案 A（ブラウザ状態をスクリプトから読める Cookie に置き、Session Management を実装する案）を選んだので、`session-management` も足しました。

合意したときのこの記録と違う点が 1 つあります。
読み返して、合意したときの理解と合っているかを確かめてください。

- 合意したときのこの記録は、3 つの機能のどれかを有効にしたときに、base が ID Token に `sid` を入れ、クライアントを記録すると書いていました。実装では、`backchannel-logout` か `frontchannel-logout` を有効にしたときだけです。`session-management` だけを有効にした OP は、`sid` を入れず、クライアントも記録しません。問い 9 の案 A で、ブラウザ状態の値に `sid` を使わないと決まり、`session-management` は `sid` もクライアントの記録も使わなくなったからです。

## いま見ているところ

図の 4 つの箱は、どれも、足した機能を有効にしたときだけ OP に現れる部分です。
「ディスカバリ」には、有効にした機能の項目（`check_session_iframe`、`frontchannel_logout_supported`、`backchannel_logout_supported` など）が載ります。
「check_session_iframe」、「iframe で開く」、「logout token を POST する」は、それぞれ Session Management、Front-Channel Logout、Back-Channel Logout の機能のコードが受け持ちます。

このケースは、[親の実装方針](../) の最初の手順で、`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` に足した項目から出てきた検討です。
`FEATURE_REGISTRY` は、`--enable` で選べる機能を 1 行に 1 つずつ並べた一覧で、行ごとに、その機能が前提にする機能（`requires`）を持ちます。
CLI は、この一覧の機能を単位に、生成するディレクトリを選びます。

この対応のほかのケースは、このケースで人が選んだ機能の単位を前提に書いています。
`backchannel-logout` と `frontchannel-logout` が共通して使う、ログインしたクライアントの記録をどのストアにどう持つかは、[クライアントを記録するストアのケース](../../logged-in-clients/client-record-store/) が決めています。
その記録から、いつ通知を送るかは、[通知を送る場面のケース](../../logged-in-clients/notification-trigger/) が決めています。

## したこと

人が選んだ案 A を、次のとおり実装しました。

CLI の拡張機能（extension）に、`backchannel-logout`、`frontchannel-logout`、`session-management` の 3 つを足しました。
どの機能も既定では無効で、`--enable` で名指したときだけ生成されます。
はじめは実験的な機能（experimental）として足し、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../feature-placement/) で人が選んだ案 A に合わせて、前提の `rp-initiated-logout` とともに拡張機能に変えました。
4 つの機能の処理は、`@maronn-openid-connect/experimental` ではなく、生成する各機能のディレクトリにあります。
3 つとも、`rp-initiated-logout` を前提にします（registry の `requires`）。
`rp-initiated-logout` を有効にせずに 3 つのどれかを有効にすると、生成は `Feature "session-management" requires the rp-initiated-logout feature: ...` の形のエラーで止まります。

機能ごとに、次のコードが生成されます。

- `backchannel-logout`：クライアントのメタデータ `backchannel_logout_uri`、logout token を作って RP へ POST する処理、ディスカバリの `backchannel_logout_supported` と `backchannel_logout_session_supported`
- `frontchannel-logout`：クライアントのメタデータ `frontchannel_logout_uri`、ログアウトしたときに iframe で開く URI（`iss` と `sid` を付けた URI）を組み立てる処理、ディスカバリの `frontchannel_logout_supported` と `frontchannel_logout_session_supported`。iframe を並べる画面は、`rp-initiated-logout` の logout エンドポイントが返す
- `session-management`：check_session_iframe のルート（`GET /session/check` と `GET /session/check/origin`。Next.js ではルートグループ `(session-management)/` の Route Handler）、成功の認可レスポンスに `session_state` を付ける処理、OP のブラウザ状態を持つ HttpOnly でない Cookie（`oidc_browser_state`）、ディスカバリの `check_session_iframe`

`backchannel-logout` と `frontchannel-logout` は、動的クライアント登録も有効にすると、`POST /register` でそれぞれのログアウトの URI を受け付けるステップも足します。

2 つの機能が使う ID Token の `sid` と、セッションにログインしたクライアントの記録は、どの機能にも置かず、機能に属さないコード（base）に置きました。
機能は、`Feature` の `session.identifiesSessions` を `true` にして、それが要ることを base に知らせます。
`backchannel-logout` と `frontchannel-logout` は `true` にし、`session-management` は持ちません。
base は、`true` にした機能が一つでもあるとき（`identifiesSessionsOf()`）だけ、ID Token に `sid` を入れ、クライアントを記録します。
3 つのどれも有効にしない OP では、ID Token と認可レスポンスは、これまでと変わりません。
ただし、問い 5 で人が選んだ案 A では、クライアントを記録するメソッドを base のストアの契約に足したので、ストアを自分で実装している利用者は、3 つを有効にしなくても、`addClient()` と `listClients()` を書くことになります。

## 根拠

実装するのは、CLI の registry の項目と、機能ごとに分けたディレクトリです。
これを決めるには、3 つの仕様が、互いに組み合わせることや、RP-Initiated Logout と組み合わせることを求めているかを確かめる必要がありました。
仕様が組み合わせを求めていれば、その単位で機能をまとめることになり、求めていなければ、分け方を OP の側で選ぶことになるからです。
あわせて、3 つの仕様が同じものを必要としているかも確かめました。
同じものを必要としているなら、それを一つの機能に置くと、ほかの機能からは使えないからです。

**なぜこの条文を引くか**：Session Management 1.0 が、ほかのログアウトの仕様とどう関わるかは、序論の最後の段落にあります。
最後の文の「ほかの 3 つの仕様」が何を指すかは、前の文に書かれているので、段落の全体を引きます。

> Both this specification and the OpenID Connect Front-Channel Logout
> 1.0 [OpenID.FrontChannel] specification use front-channel
> communication, which communicate logout requests from the OP to RPs
> via the User Agent.  In contrast, the OpenID Connect Back-Channel
> Logout 1.0 [OpenID.BackChannel] specification uses direct back-
> channel communication between the OP and RPs being logged out.  The
> OpenID Connect RP-Initiated Logout 1.0 [OpenID.RPInitiated]
> specification complements these specifications by defining a
> mechanism for a Relying Party to request that an OpenID Provider log
> out the End-User.  This specification can be used separately from or
> in combination with these other three specifications.
>
> — OIDC Session Management 1.0 §1

**この条文から決まること**：Session Management は、Front-Channel Logout、Back-Channel Logout、RP-Initiated Logout と別に使っても、組み合わせて使ってもよい仕様です。
Session Management だけを持つ OP も、ほかの仕様と一緒に持つ OP も、この仕様に従えます。

**なぜこの条文を引くか**：Front-Channel Logout 1.0 も、序論の最後に、ほかの仕様との関わりを書いています。

> This specification can be used separately from or in combination with
> OpenID Connect RP-Initiated Logout 1.0, OpenID Connect Session
> Management 1.0, and/or OpenID Connect Back-Channel Logout 1.0.
>
> — OIDC Front-Channel Logout 1.0 §1

**この条文から決まること**：Front-Channel Logout も、RP-Initiated Logout、Session Management、Back-Channel Logout と別に使えます。
RP-Initiated Logout と組み合わせることも、仕様は求めていません。

**なぜこの条文を引くか**：Back-Channel Logout 1.0 の序論にも、同じ形の文があります。

> This specification can be used separately from or in combination with
> OpenID Connect RP-Initiated Logout 1.0, OpenID Connect Session
> Management 1.0, and/or OpenID Connect Front-Channel Logout 1.0.
>
> — OIDC Back-Channel Logout 1.0 §1

**この条文から決まること**：Back-Channel Logout も、ほかの 3 つの仕様と別に使えます。
3 つの仕様のどれも、ほかの仕様を前提にしていないので、1 つずつ選べる機能に分けても、1 つの機能にまとめても、仕様に反しません。

**なぜこの条文を引くか**：いまの `rp-initiated-logout` の機能に 3 つの仕様を含める案（案 C）を比べるために、RP-Initiated Logout 1.0 の序論を引きます。

> This specification can be used separately from or in combination with
> OpenID Connect Session Management 1.0 [OpenID.Session], OpenID
> Connect Front-Channel Logout 1.0 [OpenID.FrontChannel], and/or OpenID
> Connect Back-Channel Logout 1.0 [OpenID.BackChannel].
>
> — OIDC RP-Initiated Logout 1.0 §1

**この条文から決まること**：RP-Initiated Logout も、ほかの 3 つの仕様と別に使えます。
いまの `rp-initiated-logout` の機能だけを持つ OP は、この仕様に従っていて、3 つの仕様の仕組みを足さなくても困りません。

**なぜこの条文を引くか**：3 つの機能に分けるときは、どの機能も使うものを、どこに置くかを決める必要があります。
Front-Channel Logout 1.0 は、OP がログアウトを知らせる仕組みを述べる節の最初の文で、OP がログインした RP を覚えておく必要があると書いています。

> OPs supporting HTTP-based logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their logout
> URIs to cause them to log out.
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：Front-Channel Logout を持つ OP は、ログインした RP の一覧を持つ必要があります。
一覧をどう持つかは、書かれていません。

**なぜこの条文を引くか**：Back-Channel Logout 1.0 にも、同じことを書いた節があります。

> OPs supporting back-channel logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their back-
> channel logout URIs to cause them to log out.
>
> — OIDC Back-Channel Logout 1.0 §2.3

**この条文から決まること**：Back-Channel Logout を持つ OP も、同じ一覧を必要とします。
2 つの機能が同じ一覧を使うので、一覧を片方の機能に置くと、もう片方の機能は、その機能を前提にしなければ一覧を読めません。
機能のディレクトリが別の機能のディレクトリを import できるのは、registry の `requires` にその機能を挙げたときだけだからです（`.github/scripts/lint-import-boundaries.mjs`）。
そのため案 A では、一覧と `sid` を base に置き、一覧を使う機能（`backchannel-logout` と `frontchannel-logout`）のどちらかを有効にしたときだけ使います。

引いた条文を合わせて読むと、仕様は、3 つの仕様をどう組み合わせるかも、RP-Initiated Logout を前提にするかも決めていません。
機能をいくつに分けるかと、どの機能を前提にするかには、選ぶ余地が残ります。

案 A が `rp-initiated-logout` を前提にするのは、仕様ではなく、この OP の作りによります。
この OP で、エンドユーザーがログアウトを選んでブラウザのセッションが消されるのは、`rp-initiated-logout` の logout エンドポイントだけです（`process-end-session-request.ts` の、確認なしでログアウトする道と、`approve-logout.ts`）。
問い 6 で人が選んだ案 A では、通知も、このエンドポイントでセッションを終えたときだけ送ります。
前提にしないと、Front-Channel Logout と Back-Channel Logout の機能は通知を送る場面がなく、Session Management の機能は、ログアウトでブラウザ状態を変える場面がありません。
OIDF Conformance Suite の 3 つの認定計画も、ディスカバリに `end_session_endpoint` があることを確かめ、RP-Initiated Logout でエンドユーザーをログアウトさせてから、通知や状態の変化を確かめます。
このことは、suite のソースで確かめました。

## 比べた案

- **案 A（推奨）**：`session-management`、`frontchannel-logout`、`backchannel-logout` の 3 つの実験的な機能を足し、3 つとも `rp-initiated-logout` を前提にする。使わない仕様のコード（iframe のルート、HttpOnly でない Cookie、RP への外向きの送信）は生成されない。機能が OIDF のログアウトの認定プロファイルと 1 つずつ対応するので、取りたい認定に合わせて選べる。代わりに、選ぶ機能が 3 つ増え、3 つのどれかを使うには `rp-initiated-logout` も有効にする必要がある。3 つが共通して使う `sid` とクライアントの記録は、base に置くことになる。
- **案 B**：3 つの仕様を 1 つの実験的な機能（たとえば `logout-notifications`）にまとめ、`rp-initiated-logout` を前提にする。選ぶ機能は 1 つで済み、共通の部分もその機能の中に置ける。代わりに、1 つの仕様だけを使いたい利用者の OP にも、ほかの 2 つの仕組みが生成される。たとえば Back-Channel Logout だけを使う OP にも、HttpOnly でない Cookie と check_session_iframe のルートが入る。仕様ごとに止める設定を足すと、設定が増え、選ぶ機能を減らした利点が小さくなる。
- **案 C**：いまの `rp-initiated-logout` の機能に、3 つの仕様をすべて含める。機能の名前は増えない。代わりに、いま `rp-initiated-logout` を使っている利用者が、新しい CLI で生成し直すと、iframe のルート、Cookie、RP への送信が OP に入る。RP-Initiated Logout だけで仕様に従えるのに、使わない仕組みを持つことになる。
- **案 D**：案 A と同じく 3 つの機能に分け、`rp-initiated-logout` を前提にしない。仕様の序論が書くとおり、どの機能も単独で選べる。代わりに、`rp-initiated-logout` を有効にしない OP では、Front-Channel Logout と Back-Channel Logout の機能が通知を一度も送らず、Session Management の機能のブラウザ状態がログアウトで変わらない。有効にしても働かない組み合わせを、生成のときに止められない。

## 確かめ方

先頭の `tests` 欄のテストで、次のことを確かめています。

- `packages/cli/src/__tests__/features.test.ts`：`EXTENSION_FEATURES` が 3 つの機能を `rp-initiated-logout` の後に並べること、3 つの機能が既定で無効なこと、`resolveFeatures()` が `--enable` で名指した 3 つの機能を有効にすることを確かめます。`rp-initiated-logout` を有効にせずに 3 つのどれかを有効にすると、`requiresReason` を添えた `requires the rp-initiated-logout feature` のエラーで止まり、一緒に有効にすれば止まらないことも、機能ごとに確かめます。
- `packages/cli/src/__tests__/cli.test.ts`：知らない機能を名指したときのエラーが、拡張機能の一覧に 3 つの機能を並べることを確かめます。
- 同じ `cli.test.ts` の describe「--enable backchannel-logout, frontchannel-logout and session-management」：Hono と Next.js で、`rp-initiated-logout` と 3 つのどれか一つを有効にすると、3 つのうちその機能のディレクトリだけが生成され、`features/enabled.ts` にその機能が入ることを、機能ごとに確かめます。Next.js では、check_session_iframe の Route Handler を置くルートグループ `(session-management)` が、`session-management` を有効にしたときだけ生成されることも確かめます。`rp-initiated-logout` だけを有効にしたときは、3 つの機能のどれも生成されず、`features/enabled.ts` にも入らないことを確かめます。機能を 1 つずつ選べて、選ばなかった機能のコードが生成されないことは、案 A が得るものとして「比べた案」に挙げた点です。
- `packages/cli/src/__tests__/flow-catalog.test.ts`：すべての機能を有効にしたフロー文書に、`session-management` の check_session_iframe のエンドポイント（`check-session`）が入ることを確かめます。
- Hono と Next.js の `features/feature.test.ts`：`identifiesSessions` を `true` にした機能が一つでもあれば `identifiesSessionsOf()` が `true` を返し、無ければ `false` を返すことを確かめます。
- 3 つの機能の `feature.test.ts`：Hono で、機能が持つものがディスカバリと `session` のフック（`session-management` は、それに加えて check_session_iframe のルート）だけであることと、`identifiesSessionsOf()` が `backchannel-logout` と `frontchannel-logout` では `true`、`session-management` では `false` になることを確かめます。Next.js では、`frontchannel-logout` と `session-management` の `feature.test.ts` で、同じ `identifiesSessionsOf()` の値を確かめます。

生成した OP が型検査を通るかは、`pnpm --filter @maronn-openid-connect/cli test:matrix` が確かめます。
このスクリプトは vitest のテストではないので、`tests` 欄には書いていません。
Hono、Express、Fastify、Next.js のそれぞれで、3 つの機能を一つずつ（前提の `rp-initiated-logout` と一緒に）有効にした組み合わせと、すべての機能を有効にした組み合わせを生成し、`tsc --noEmit` にかけます。
実装のときに走らせ、164 の組み合わせがすべて型検査を通りました。

OIDF Conformance Suite には、CLI の機能の分け方を確かめる検査はありません。
[ログアウトの認定計画を手元と CI で走らせる実装方針](../../conformance/) は、3 つの機能をすべて有効にして生成したサンプルの OP に、4 つの認定計画を走らせるためのページです。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 1 の、session-management、frontchannel-logout、backchannel-logout の 3 つの実験的な機能を足し、どれも rp-initiated-logout を前提にする案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](../feature-placement/) で人が選んだ案 A に合わせて、3 つの機能を実験的な機能から拡張機能に変え、「したこと」と「確かめ方」と `tests` 欄を直した。機能の分け方と前提の機能は変えていない。
