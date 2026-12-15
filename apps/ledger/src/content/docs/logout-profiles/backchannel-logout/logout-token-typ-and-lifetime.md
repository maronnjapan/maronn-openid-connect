---
title: "ログアウトトークンの typ、有効期限、sub と sid"
description: 仕様が OP に任せている、ログアウトトークンのヘッダーの typ の値、exp までの秒数、sub と sid のどちらを入れるかを、OP がどう決めるかのケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.4
  - OIDC Back-Channel Logout 1.0 §4.1
  - OIDC Back-Channel Logout 1.0 §4
  - OIDC Back-Channel Logout 1.0 §2.2
focus: [ backchannel ]
tests:
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should sign with the given %s key, with typ logout+jwt and the kid of the key'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should sign the claims of a Logout Token with sub and sid and without a nonce'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should expire the token logoutTokenExpiresIn seconds after it was issued'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should POST one Logout Token to each client of the session that registered a backchannel_logout_uri'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should sign the token of each client with the key of its ID Tokens'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.test.ts › buildLogoutTokenClaims › Required claims › should return every required claim with the event and both sub and sid'
conformance:
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

ログアウトトークンのうち、仕様が OP に任せている 3 つの点を、どう決めたかを残したページです。
3 つの点は、ヘッダーの `typ` の値、`exp` までの秒数、`sub` と `sid` のどちらを入れるかです。
5 つの案を比べ、人が選んだ案 A のとおりに実装しました。
読むと、実装した形と、ほかの案を採らなかった理由が分かります。
仕様が必須とする claim と署名の鍵は、前のケース [ログアウトトークンの claim と署名](../logout-token-claims/) で決めています。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 7 として尋ね、人が案 A を選びました。
問い 7 は、次のケース [ログアウトリクエストの送り方](../logout-request-delivery/) と合わせて一つの問いにしています。
ヘッダーの `typ` を `logout+jwt` にし、`exp` を `iat` の 120 秒後にし、`sub` と `sid` をどのクライアントにも両方入れる案で、そのとおりに実装しました。

実装のときに決めた次の点を確かめてください。

- `sub` に、終えたセッションのエンドユーザーをそのまま入れること。この OP のディスカバリの `subject_types_supported` は `public` だけで、ID Token もセッションのエンドユーザーをそのまま `sub` に入れるので、同じ値になります。

ほかに、このケースで人に判断してほしいことは残っていません。

## いま見ているところ

図の「RP の backchannel_logout_uri へ logout token を POST する」の箱で、送るトークンを作るところです。
[親の実装方針](../) の「ログアウトトークンを署名する」で示す `signLogoutToken()` は、同じ機能の `logout-token-claims.ts` の `buildLogoutTokenClaims()` に `subject` と `sessionId` を渡し、`exp` までの秒数を設定の `backchannelLogoutConfig.logoutTokenExpiresIn` から読み、ヘッダーの `typ` に `LOGOUT_TOKEN_TYPE`（`logout+jwt`）を入れます。
渡す `subject` と `sid` は、「セッションが終わったら、クライアントごとに並べて送る」で示す `notifyBackchannelLogout()` が、`session.ended` で受け取った終えたセッションのエンドユーザーと `sid` を、そのまま渡します。
このケースは、その 3 つの値を決めました。
前のケース [ログアウトトークンの claim と署名](../logout-token-claims/) は、同じ関数のうち、仕様が一つに決めている claim と署名の鍵を扱いました。

## したこと

人が選んだ案 A のとおりに、OP は次のようにログアウトトークンを作るようになりました。

- ヘッダーの `typ` を `logout+jwt` にします。ヘッダーには、ほかに署名鍵の `alg` と `kid` を入れます。
- `exp` を、`iat` の 120 秒後にします。秒数は設定の `backchannelLogoutConfig.logoutTokenExpiresIn` で変えられ、既定が 120 です。
- `sub` と `sid` を、どのトークンにも両方入れます。`sub` は、終えたセッションのエンドユーザーのサブジェクトで、ID Token の `sub` と同じ値です。`sid` は、base の `endBrowserSession()` が [ID Token に sid を入れる](../../session-id/) の `sessionIdClaimOf()` でセッション ID から作り、`session.ended` に渡す値で、そのセッションで発行した ID Token の `sid` と同じ値です。
- クライアントが登録した `backchannel_logout_session_required` の値は読みません。どのクライアントにも `sid` を送るからです。動的クライアント登録は、この値を保存し、登録の応答で返します。

`buildLogoutTokenClaims()` は、`sub` と `sid` のどちらか一方だけを渡しても使える関数で、この対応の準備で `packages/experimental` に置いたときから変えていません。

## 根拠

実装したのは、`signLogoutToken()` が作るヘッダーと、claim のうち `exp`、`sub`、`sid` です。
これを決めるには、仕様が 3 つの点をどの強さで定めているかを確かめる必要がありました。
強さが必須なら選ぶ余地はなく、推奨や許可なら、OP が選ぶことになるからです。

**なぜこの条文を引くか**：まず、ヘッダーの `typ` です。
ログアウトトークンを定める Back-Channel Logout 1.0 §2.4 の最後の段落が、トークンに型を付けることを書いています。
その後の注も、`typ` の値に触れているので、一緒に引きます。

> It is RECOMMENDED that Logout Tokens be explicitly typed.  This is
> accomplished by including a "typ" (type) Header Parameter with a
> value of "logout+jwt" in the Logout Token.  See Section 4.1 for a
> discussion of the security and interoperability considerations of
> using explicit typing.
>
> NOTE: The Logout Token is compatible with the Security Event Token
> (SET) [RFC8417] specification, but uses a more specific "typ" (type)
> value.
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：ヘッダーの `typ` に `logout+jwt` を入れることは推奨（RECOMMENDED）で、必須ではありません。
型を付けるなら、値は `logout+jwt` です。
型を付けないことも、別の値にすることも、条文には反しません。

**なぜこの条文を引くか**：§2.4 が参照する §4.1 は、型を付けることの利点と、互換性への影響を書いています。
OP が型を付けたときに、受け取る RP の側で何が起きうるかを確かめるために引きます。

> Including
> an explicit type in issued Logout Tokens is a best practice.  Note
> however, that requiring explicitly typed Logout Tokens will break
> most existing deployments, as existing OPs and RPs are already
> commonly using untyped Logout Tokens.  However, requiring explicit
> typing would be a good idea for new deployment profiles where
> compatibility with existing deployments is not a consideration.
>
> — OIDC Back-Channel Logout 1.0 §4.1

**この条文から決まること**：発行するトークンに型を付けることは、よい慣行（best practice）とされています。
既存の環境を壊すと書かれているのは、型の付いたトークンを求めることで、型を付けて送ることではありません。
型を見ない RP は、型の付いたトークンもそのまま受け取ります。
ただし、`typ` を `JWT` に限って確かめる RP があれば、その RP は `logout+jwt` のトークンを拒みます。
そうした RP がどれだけあるかは、確かめていません。

**なぜこの条文を引くか**：次に、有効期限です。
§2.4 の claim の一覧は、`exp` を次のように定めています。

> exp
> REQUIRED.  Expiration time, as specified in Section 2 of
> [OpenID.Core].
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：`exp` は必ず入れます（REQUIRED）。
`iat` から何秒後にするかは、この条文では決まりません。

**なぜこの条文を引くか**：有効期限の長さに触れているのは、セキュリティの考慮を書いた §4 です。

> OPs are encouraged to use short expiration times in Logout Tokens,
> preferably at most two minutes in the future, to prevent captured
> Logout Tokens from being replayable.
>
> — OIDC Back-Channel Logout 1.0 §4

**この条文から決まること**：短い有効期限が勧められていて、望ましいのは 2 分以内です。
盗まれたログアウトトークンを、後で使い回されないようにするためです。
RFC 2119 の強さの語は付いていないので、長さは OP が選びます。
案 A の 120 秒は、勧められた上限の 2 分です。

**なぜこの条文を引くか**：最後に、`sub` と `sid` です。
§2.4 は、どちらを入れるかを、claim の一覧の後の文で定めています。

> A Logout Token MUST contain either a "sub" or a "sid" Claim, and MAY
> contain both.  If a "sid" Claim is not present, the intent is that
> all sessions at the RP for the End-User identified by the "iss" and
> "sub" Claims be logged out.
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：少なくとも一方は必須（MUST）で、両方を入れてもよい（MAY）です。
`sid` が無いトークンは、`iss` と `sub` が示すエンドユーザーの、RP のすべてのセッションをログアウトさせる意図と読まれます。
OP がログアウトのエンドポイントで終えるのは、一つのブラウザのセッションだけです。
そのため、`sid` を入れないと、RP は、OP で終わったセッションより広い範囲をログアウトさせることになります。

**なぜこの条文を引くか**：RP は、`sid` を求めるかどうかを、登録のメタデータで示せます。
§2.2 の、そのメタデータの説明を引きます。
案 D は、この値で `sid` を入れるかを決める案です。

> backchannel_logout_session_required
> OPTIONAL.  Boolean value specifying whether the RP requires that a
> "sid" (session ID) Claim be included in the Logout Token to
> identify the RP session with the OP when the
> "backchannel_logout_uri" is used.  If omitted, the default value
> is "false".
>
> — OIDC Back-Channel Logout 1.0 §2.2

**この条文から決まること**：この値は、RP が `sid` を求めるかどうかを示します。
求めない RP に `sid` を送ってはならない、とは書かれていません。
そのため、この値によらずにどのクライアントにも `sid` を送ることも、`true` のクライアントにだけ送ることも、条文に反しません。

引いた条文を合わせて読むと、`typ` は推奨、有効期限の長さは勧め、`sub` と `sid` は一方が必須で両方も許される、という強さです。
3 つの点のどれにも、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：`typ` を `logout+jwt` にし、`exp` を `iat` の 120 秒後にし（設定 `logoutTokenExpiresIn` で変えられる）、`sub` と `sid` をどのクライアントにも両方入れる。得るものは、3 つある。1 つ目は、RP がヘッダーでログアウトトークンを見分けられ、ID Token と取り違えにくくなることである。2 つ目は、盗まれたトークンを使い回せる時間が 2 分で終わることである。3 つ目は、RP が `sid` でセッションを、`sub` でエンドユーザーを探せることで、どちらで記録している RP も、OP で終わったセッションだけをログアウトさせられる。失うものは、`typ` を `JWT` に限って確かめる RP があれば拒まれることと、RP の時計が 2 分以上ずれていると期限切れとして拒まれることである。
- **案 B**：`typ` を、ID Token と同じ `JWT` にする（ほかは案 A と同じ）。得るものは、ID Token を検証するのと同じ設定の JWT のライブラリで受け取れることである。失うものは、ヘッダーで型を見分けられなくなることで、ID Token との取り違えを防ぐのは、`events` があり `nonce` が無いことだけになる。
- **案 C**：`exp` を、ID Token の有効期限（設定の `idTokenExpiresIn`、既定 3600 秒）に合わせる（ほかは案 A と同じ）。得るものは、時計のずれが大きい RP でも受け取れることと、設定が一つ減ることである。失うものは、盗まれたトークンを 1 時間まで使い回せることで、勧められた 2 分を大きく超える。
- **案 D**：`sid` を、`backchannel_logout_session_required` を `true` で登録したクライアントにだけ入れ、ほかのクライアントには `sub` だけを入れる（ほかは案 A と同じ）。得るものは、RP が登録した求めに沿って、送る claim を変えられることである。失うものは、`sid` を求めなかった RP が、そのエンドユーザーの RP のすべてのセッションをログアウトさせることである。`backchannel_logout_session_required` を読む関数も要る。[ログアウトのメタデータをクライアントに持たせる](../../logout-client-metadata/) は、案 A が選ばれたので、この関数を置いていない。
- **案 E**：`sid` だけを入れ、`sub` を入れない（ほかは案 A と同じ）。得るものは、ログアウトトークンにエンドユーザーの識別子が載らないことである。ただし、同じ RP は ID Token で同じ `sub` を受け取っている。失うものは、`sid` を記録していない RP が、どのセッションをログアウトさせればよいかを見つけられないことである。

## 確かめ方

人が選んだ案 A を、先頭の `tests` 欄に挙げたテストで確かめています。
Next.js の雛形の同じファイルにはテストが無く、2 つの木のファイルは同じ内容なので、Hono のテストが両方の内容を確かめます。
`logout-token-claims.test.ts` だけは、Next.js の雛形にも同じテストを置きました。

- `backchannel-logout/logout-token.test.ts` の `signLogoutToken`：RS256 と ES256 の鍵のそれぞれで、ヘッダーが `alg`、`typ: logout+jwt`、`kid` の 3 つだけであることを確かめます。既定の設定で `exp` が `iat` の 120 秒後になり、`sub` と `sid` が渡した値になることと、設定の `logoutTokenExpiresIn` を 30 にすると `exp` が `iat` の 30 秒後になることも確かめます。
- `backchannel-logout/delivery.test.ts` の `notifyBackchannelLogout`：`backchannel_logout_session_required` を登録していない 2 つのクライアントへのトークンのどちらにも、セッションのエンドユーザーの `sub` と、`session.ended` に渡された `sid` が入ることを確かめます。2 つのトークンのヘッダーの `typ` が `logout+jwt` であることも確かめます。
- `backchannel-logout/feature.test.ts` の `backchannelLogout`：ログアウトのエンドポイントにリクエストを送り、RP に届いたトークンの `sub` がセッションのエンドユーザーで、`sid` が同じセッション ID の `sessionIdClaimOf()` の値であることを確かめます。
- `backchannel-logout/logout-token-claims.test.ts` の `buildLogoutTokenClaims`：`expiresIn` を足した `exp` と、`sub` と `sid` の両方を返すことを確かめます。

OIDF Conformance Suite の `oidcc-backchannel-rp-initiated-logout` は、ログアウトトークンに `sub` があれば、フローで受け取った ID Token の `sub` と同じであることを（`CheckIdTokenSubMatchesLogoutToken`）、`sid` があれば、ID Token の `sid` と同じであることを（`CheckIdTokenSidMatchesLogoutToken`）確かめます。
どちらかが無ければ、その検査は飛ばします。
`typ` と `exp` は確かめません。
Suite の静的なクライアントは `backchannelLogoutSessionRequired: true` で登録され（`tests/conformance/scripts/create-op-config.mjs`）、動的登録でも Suite は `backchannel_logout_session_required: true` を送ります。
そのため、Suite は、案 A から案 E のどれでも通り、案を見分けません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 7 の、ログアウトトークンの typ を logout+jwt、有効期限を 2 分にし、sub と sid を常に入れる案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`buildLogoutTokenClaims()` を `packages/experimental` から同じ機能の `logout-token-claims.ts` へ移したので、その名前と、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
