---
title: "ログアウトリクエストの送り方"
description: ログアウトのエンドポイントでセッションを終えた OP が、ログアウトトークンを各クライアントの backchannel_logout_uri へどう送り、届かないときや宛先が内部のアドレスのときにどうするかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.5
  - OIDC Back-Channel Logout 1.0 §2.3
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC Back-Channel Logout 1.0 §2.8
  - OIDC Back-Channel Logout 1.0 §2.2
  - OIDC Back-Channel Logout 1.0 §1
focus: [ backchannel ]
tests:
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should POST the token as the only form parameter, without following redirects and with a timeout'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should take HTTP %i as a logout of the RP'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should take HTTP %i as a failure and log the host and the status without the token'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should give up on an RP that does not answer within requestTimeoutMs, and log the timeout'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should take a failed connection as a failure, log only the name of the error and not throw'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should send nothing to a URI with %s, and log its host'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should send to http and localhost when allowInsecureClientJwksUri is on'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › sendLogoutRequest › should send with the global fetch when the provider has no outboundFetch'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should POST one Logout Token to each client of the session that registered a backchannel_logout_uri'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should send the requests in parallel'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should go on with the other clients when one request fails, and neither throw nor retry'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should log a client it cannot look up and still notify the others'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should send nothing when no client of the session registered a backchannel_logout_uri'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should notify a client that has backchannel_logout_uri in its registration metadata'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › isAllowedBackchannelLogoutUri › should allow an https URL of a public host, with a port and a query'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › isAllowedBackchannelLogoutUri › should refuse %s'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › isAllowedBackchannelLogoutUri › should refuse %s even for development'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/client-metadata.test.ts › isAllowedBackchannelLogoutUri › should allow http, localhost and private addresses when insecure URIs are allowed'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should POST the Logout Tokens when a session ends and add nothing to the answer of the logout endpoint'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should leave out a hook that throws, go on with the next feature and log only the id of the feature'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should log the browser out when a feature fails at the ended session'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-request.test.ts › buildLogoutRequestBody › should put the token into the logout_token form parameter'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-request.test.ts › isSuccessfulLogoutResponse › should take 200 and 204 as success and anything else as failure'
conformance:
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

ログアウトトークンを RP へ送るときの振る舞いを、どう決めたかを残したページです。
送る形（POST と本文）は仕様が決めていますが、並べて送るか、どれだけ待つか、届かないときにどうするか、どの宛先なら送るかは、OP に任されています。
5 つの案を比べ、人が選んだ案 A のとおりに実装しました。
送るトークンの中身は、前の 2 つのケース [ログアウトトークンの claim と署名](../logout-token-claims/) と [ログアウトトークンの typ、有効期限、sub と sid](../logout-token-typ-and-lifetime/) で決めています。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 7 として尋ね、人が案 A を選びました。
問い 7 は、前のケース [ログアウトトークンの typ、有効期限、sub と sid](../logout-token-typ-and-lifetime/) と合わせて一つの問いにしています。
並べて送り、1 件ごとに 5 秒で打ち切り、失敗してもログアウトを続け、`jwks_uri` と同じ規則の宛先にだけ送る案で、そのとおりに実装しました。

実装のときに決めた次の点を確かめてください。

- 送る前の規則は、クライアントの種別を見ません。そのため、`allowInsecureClientJwksUri` を有効にした開発用の OP は、静的なクライアント（設定やデータベースに登録したクライアント）なら、パブリッククライアントの `http` の URI にも送ります。動的クライアント登録は、パブリッククライアントの `http` の URI を登録のときに断ります。
- クライアントを探す処理が投げたときと、署名の鍵を選べないときも、送信の失敗と同じに、ログに書いてほかのクライアントへの送信を続けます。

`backchannel_logout_uri` を登録するときの規則と、この送る前の規則は違います。
機密クライアントは `http` の URI や私設のアドレスの URI を登録でき、OP はそこへ送りません。
登録のときにも送る前の規則を当てるかは、[登録するログアウトの URI を確かめる](../../logout-client-metadata/logout-uri-validation/) で人に尋ねたままです。
ほかに、このケースで人に判断してほしいことは残っていません。

## いま見ているところ

図の「RP の backchannel_logout_uri へ logout token を POST する」の箱です。
[親の実装方針](../) の「送る先の規則を、jwks_uri と同じにする」「ログアウトリクエストを送る」「セッションが終わったら、クライアントごとに並べて送る」で示す 3 つの関数から出てきた検討です。
`isAllowedBackchannelLogoutUri()` は、URI が送ってよい宛先かを返します。
`sendLogoutRequest()` は、その規則に通る URI へログアウトトークンを POST し、成功したかを返します。
`notifyBackchannelLogout()` は、機能の `session.ended` から呼ばれ、終えたセッションのクライアントごとにトークンを作り、`sendLogoutRequest()` で送ります。

手前の「セッションを終える」の箱から、どの場面でこの処理が呼ばれるかは、[ログアウトを知らせる場面](../../logged-in-clients/notification-trigger/) で決めています。
宛先の `backchannel_logout_uri` を登録のときにどう確かめるかは、[登録するログアウトの URI を確かめる](../../logout-client-metadata/logout-uri-validation/) で決めています。
このケースは、送るときの宛先の確かめ方を決めました。

## したこと

人が選んだ案 A のとおりに、OP は次のように送るようになりました。

ログアウトのエンドポイントがセッションを終えると、機能の `session.ended` から `notifyBackchannelLogout()` が呼ばれます。
この関数は、セッションに記録したクライアントのうち、`backchannel_logout_uri` を登録したクライアントのそれぞれへ、ログアウトトークンを一つずつ、並べて送ります。
見つからないクライアントと、`backchannel_logout_uri` を登録していないクライアントには送りません。
送る前に、`isAllowedBackchannelLogoutUri()` が URI を次の規則で確かめます。
規則は、クライアントの `jwks_uri` から鍵を取るときに core の `validateClientJwksUri()` が使う規則と同じです。

- スキームが `https` であること
- userinfo とフラグメントを含まないこと
- ホストが `localhost` やその下の名前でなく、ループバック、私設、リンクローカルの IP アドレスのリテラルでもないこと

規則に合わない URI には送らず、ホストと理由だけをログに書きます。
設定の `allowInsecureClientJwksUri` が `true` の開発用の OP では、`jwks_uri` と同じく、`http` と、`localhost` や私設のアドレスにも送ります。
userinfo とフラグメントを含む URI には、この設定でも送りません。
ホストの名前が DNS でどのアドレスに解決されるかは、`jwks_uri` と同じく確かめません。
その確認が要る環境では、`jwks_uri` と同じく、`outboundFetch` に egress プロキシを通る fetch を渡します。

1 件の送信は、次のようにします。

- `POST` で、`Content-Type: application/x-www-form-urlencoded` の本文 `logout_token=<トークン>` を送ります。本文には、ほかの値を入れません。
- fetch は、依存の `outboundFetch` を使い、無ければ `globalThis.fetch` を使います。
- リダイレクトには従いません（`redirect: 'manual'`）。3xx の応答と、`type` が `opaqueredirect` の応答は、失敗として扱います。
- 5 秒で打ち切ります（`AbortSignal.timeout()`）。秒数は設定の `backchannelLogoutConfig.requestTimeoutMs` で変えられ、既定が 5000 ミリ秒です。
- 応答の本文は読まずに捨てます。
- 200 と 204 を成功とし、それ以外の応答、打ち切り、接続の失敗は、失敗として扱います。失敗は、ホストと、状態コードかエラーの名前だけをログに書きます。トークン、URI の全体、エラーのメッセージは書きません。
- 失敗しても送り直しません。

クライアントを探す処理が投げたときと、署名の鍵を選べないときも、ログに書いて、ほかのクライアントへの送信を続けます。
ログには、宛先のホストが分かっていればそのホストと、エラーの名前だけを書きます。

ログアウトのエンドポイントは、すべての送信が終わるか打ち切られるまで待ってから、`post_logout_redirect_uri` へのリダイレクトか、ログアウトした画面を返します。
送信が失敗しても、セッションはすでに消えているので、ログアウトはそのまま終わり、エンドユーザーにエラーは見せません。
`notifyBackchannelLogout()` は、どの失敗でも投げません。
仮に機能の `session.ended` が投げても、base の `endBrowserSession()` が機能ごとに受けてログに書くので、ログアウトは続きます。
並べて送るので、待つ時間は、遅い RP がいくつあっても、およそ 1 件分の 5 秒までです。

OIDF Conformance Suite を手元と CI で走らせるときの `backchannel_logout_uri` は、`https://conformance-nginx:8443/test/a/<alias>/backchannel_logout` です（`tests/conformance/scripts/create-op-config.mjs`）。
`https` で、ホストは IP アドレスのリテラルでも `localhost` でもないので、この規則に合います。

## 根拠

実装したのは、ログアウトトークンを各クライアントへ送る `notifyBackchannelLogout()` と `sendLogoutRequest()` と、送る先を確かめる `isAllowedBackchannelLogoutUri()` です。
これを決めるには、仕様で 6 つのことを確かめる必要がありました。
送る形、並べて送るか、応答を返す前に待つか、成功と失敗の見分け方、送り直すか、どの宛先なら送るかです。

**なぜこの条文を引くか**：ログアウトトークンを送る形を定めるのは、Back-Channel Logout 1.0 §2.5 です。
§2.5 の最初の 2 つの段落が、方法と本文を書いています。

> The OP uses an HTTP POST to the registered back-channel logout URI to
> trigger the logout actions by the RP.  The POST body uses the
> "application/x-www-form-urlencoded" encoding and must include a
> "logout_token" parameter containing a Logout Token from the OP for
> the RP identifying the End-User to be logged out.
>
> The POST body MAY contain other values in addition to "logout_token".
> Values that are not understood by the implementation MUST be ignored.
>
> — OIDC Back-Channel Logout 1.0 §2.5

**この条文から決まること**：OP は、登録された URI へ HTTP の POST で送り、本文は `application/x-www-form-urlencoded` で、`logout_token` にログアウトトークンを入れます。
ほかの値を入れてもよい（MAY）とされていますが、OP が入れる値は無いので、`logout_token` だけを送ります。
登録された URI へ送るので、URI にクエリがあれば、そのまま残ります。
送るタイミング、並べるか、待つ時間は、この条文では決まりません。

**なぜこの条文を引くか**：複数の RP へどう送るかは、ログインした RP を覚えることを書いた §2.3 の最後の文にあります。

> OPs are encouraged to send
> logout requests to them in parallel.
>
> — OIDC Back-Channel Logout 1.0 §2.3

**この条文から決まること**：並べて送ることが勧められています。
強さの語は付いていないので、1 件ずつ送ることも条文には反しません。
1 件ずつ送ると、遅い RP の数だけ待つ時間が延びるので、案 A は並べて送ります。

**なぜこの条文を引くか**：送り終えるまで応答を待つかは、ログアウトのエンドポイントを定める RP-Initiated Logout 1.0 の §3 の最後の文が決めています。

> The post-logout
> redirection is performed after the OP has finished notifying the RPs
> that logged in with the OP for that End-User that they are to log out
> the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

**この条文から決まること**：`post_logout_redirect_uri` へ戻すのは、RP に知らせ終えた後です。
そのため、OP は送信が終わるまで、リダイレクトの応答を返せません。
応答しない RP を待ち続けると、エンドユーザーのログアウトも終わらないので、1 件ごとに待つ時間の上限が要ります。
上限の長さは、どの条文も決めていません。
案 A の 5 秒は、`request_uri` を取るときの core の既定と、`jwks_uri` を取るときの OP の設定の既定（どちらも 3 秒）より少し長く、エンドユーザーが待てる長さとして選んだ値です。

**なぜこの条文を引くか**：送信が成功したかを、RP の応答のどの状態コードで見分けるかは、RP の応答を定める §2.8 にあります。

> If the logout succeeded, the RP MUST respond with HTTP 200 OK.
> However, note that some Web frameworks will substitute an HTTP 204 No
> Content response for an HTTP 200 OK when the HTTP body is empty.
> Therefore, OPs should be prepared to also process an HTTP 204 No
> Content response as a successful response.
>
> If the logout request was invalid or the logout failed, the RP MUST
> respond with HTTP 400 Bad Request.
>
> — OIDC Back-Channel Logout 1.0 §2.8

**この条文から決まること**：成功した RP は 200 を返し（MUST）、OP は 204 も成功として扱えるようにしておきます。
失敗した RP は 400 を返します（MUST）。
そこで、200 と 204 を成功とし、ほかの応答を失敗とします。
失敗したときに OP が何をするか、ログアウトを続けるか止めるかは、書かれていません。
案 A は、失敗をログに書き、ログアウトを続けます。

**なぜこの条文を引くか**：届かなかった送信を送り直すかは、§2.5 の最後の段落が書いています。

> The OP should not retransmit a Back-Channel Logout Request unless the
> OP suspects that previous transmissions may have failed due to
> potentially recoverable errors (such as network outage or temporary
> service interruption at either the OP or RP).  In this case, the OP
> SHOULD delay retransmission for an appropriate amount of time to
> avoid overwhelming the RP.  In all other cases, the OP SHOULD NOT
> retransmit a Back-Channel Logout Request.  (Note that this is the
> same retransmission logic as specified in Push-Based Security Event
> Token (SET) Delivery Using HTTP [RFC8935].)
>
> — OIDC Back-Channel Logout 1.0 §2.5

**この条文から決まること**：送り直してよいのは、ネットワークの障害など、回復しうる理由で届かなかったと考えられるときだけで、そのときも時間を空けるべきです（SHOULD）。
それ以外は、送り直すべきではありません（SHOULD NOT）。
送り直さないことは、どの場合も条文に反しません。
送り直すなら、時間を空けて後で送る仕組みが要ります。

**なぜこの条文を引くか**：どの宛先なら送るかを考えるために、まず、RP が登録する `backchannel_logout_uri` のスキームについて、§2.2 の説明を引きます。

> backchannel_logout_uri
> OPTIONAL.  RP URL that will cause the RP to log itself out when
> sent a Logout Token by the OP.  This URL SHOULD use the "https"
> scheme and MAY contain port, path, and query parameter components;
> however, it MAY use the "http" scheme, provided that the Client
> Type is "confidential", as defined in Section 2.1 of OAuth 2.0
> [RFC6749], and provided the OP allows the use of "http" RP URIs.
>
> — OIDC Back-Channel Logout 1.0 §2.2

**この条文から決まること**：URI は `https` であるべきです（SHOULD）。
`http` を使ってよい（MAY）のは、機密クライアントで、しかも OP が `http` を許すときだけです。
OP が `http` を許すかは OP が選べるので、`https` だけに送ることも条文に合います。
ホストがどのアドレスかについては、書かれていません。

**なぜこの条文を引くか**：ホストのアドレスを制限してよいかを考えるために、バックチャネルの制約を書いた §1 の段落を引きます。

> Another significant limitation of back-channel logout is that the
> RP's back-channel logout URI must be reachable from all the OPs used.
> This means, for instance, that the RP cannot be behind a firewall or
> NAT when used with public OPs.
>
> — OIDC Back-Channel Logout 1.0 §1

**この条文から決まること**：RP の URI は、使うすべての OP から届く場所になければならず、公開された OP と組むなら、RP をファイアウォールや NAT の後ろに置けません。
公開された OP にとって、私設のアドレスの RP は、もともと届く宛先ではありません。
一方で、OP が POST を送る先はクライアントが登録した値です。
動的クライアント登録は、生成したままの設定では、初期アクセストークンを求めずに誰でも登録できます。
宛先を制限しないと、OP が、OP と同じ内部のネットワークにあるサービスへ POST を送る道具になります。
この OP は、`jwks_uri` で同じ危険を防ぐために、宛先を `https` の公開されたホストに限っています（設定 `allowInsecureClientJwksUri` の説明）。
案 A は、`backchannel_logout_uri` にも同じ規則を当てます。
その代わり、OP と同じ内部のネットワークにある RP には、開発用の設定を有効にしない限り知らせられません。

引いた条文を合わせて読むと、POST で `logout_token` を送ることと、200 と 204 を成功とすることは、仕様が決めています。
並べて送るか、待つ時間の上限、失敗したときにログアウトを続けるか、送り直すか、`http` と内部のアドレスに送るかには、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：並べて送り、1 件ごとに 5 秒で打ち切り、すべてが終わってから応答を返す。失敗はホストと理由だけをログに書き、ログアウトを続け、送り直さない。宛先は `jwks_uri` と同じ規則で、`https` の公開されたホストだけにする（開発用の `allowInsecureClientJwksUri` が `true` なら、`http` と内部のアドレスにも送る）。得るものは、遅い RP や落ちている RP があっても、エンドユーザーのログアウトが 5 秒ほどで終わることと、`post_logout_redirect_uri` へ戻すのが知らせ終えた後になることである。動的クライアント登録で登録された URI を使って、OP から内部のネットワークへ POST を送らせることもできない。失うものは、一時的に落ちていた RP には、ログアウトが伝わらないままになることと、OP と同じ内部のネットワークにある RP へ知らせるには、`jwks_uri` の制限も一緒に外す開発用の設定を有効にするしかないことである。
- **案 B**：送信を待たずに、すぐにリダイレクトかログアウトした画面を返し、送信は応答の後に続ける（ほかは案 A と同じ）。得るものは、エンドユーザーが RP の応答を待たないことである。失うものは、RP に知らせ終える前に `post_logout_redirect_uri` へ戻すことになり、RP-Initiated Logout 1.0 の順序と食い違うことである。Cloudflare Workers では、応答の後も処理を続けさせるには `waitUntil` のような仕組みが要るが、この OP のコードはその仕組みを使っていない。
- **案 C**：回復しうる理由（打ち切り、接続の失敗、5xx の応答）で失敗した送信を、時間を空けて送り直す（ほかは案 A と同じ）。得るものは、一時的に落ちていた RP にも、後でログアウトが伝わることである。失うものは、送り直すトークンと宛先を、応答を返した後も覚えて送る仕組み（保存先と、時間が来たら動く処理）が要ることである。この OP には、その仕組みが無い。
- **案 D**：宛先の規則を仕様が許す範囲まで広げ、機密クライアントの `http` の URI にも送り、ホストのアドレスを制限しない（ほかは案 A と同じ）。得るものは、OP と同じ内部のネットワークにある RP にも、設定を変えずに知らせられることである。失うものは、動的クライアント登録でクライアントを登録できる人が、OP から内部のサービスへ POST を送らせられることである。`http` では、ログアウトトークンが暗号化されずに流れる。
- **案 E**：送信が一つでも失敗したら、ログアウトした画面の代わりにエラーの画面を出す（セッションは消す。ほかは案 A と同じ）。得るものは、エンドユーザーが、RP にログアウトが伝わらなかったことを知れることである。失うものは、エンドユーザーには直す手段が無いのにエラーを見せることと、`post_logout_redirect_uri` へ戻れなくなることである。

## 確かめ方

人が選んだ案 A を、先頭の `tests` 欄に挙げたテストで確かめています。
Next.js の雛形の同じファイルにはテストが無く、2 つの木のファイルは同じ内容なので、Hono のテストが両方の内容を確かめます。
`logout-request.test.ts` だけは、Next.js の雛形にも同じテストを置きました。
fetch は、`outboundFetch` に渡したスタブで置き換えています。

- `delivery.test.ts` の `sendLogoutRequest`：`POST`、`Content-Type: application/x-www-form-urlencoded`、本文 `logout_token=<トークン>`、`redirect: 'manual'`、打ち切りの `signal` を付けて一度だけ送ることを確かめます。200 と 204 の応答で `true` を、400、401、500、302 の応答で `false` を返し、ログにホストと状態コードだけを書くことを確かめます。`requestTimeoutMs` を過ぎても答えない RP の送信を打ち切ること、接続の失敗で投げずに `false` を返し、ログにエラーの名前だけを書くことも確かめます。`http`、`localhost`、私設のアドレス、リンクローカルのアドレス、userinfo、フラグメントを含む URI には、fetch を呼ばずに `false` を返すことと、`allowInsecureClientJwksUri` が `true` なら `http` の `localhost` へ送ることも確かめます。`outboundFetch` が無い OP では、`globalThis.fetch` で送ることも確かめます。
- `delivery.test.ts` の `notifyBackchannelLogout`：`backchannel_logout_uri` を登録した 2 つのクライアントへ 1 件ずつ送り、登録していないクライアントと見つからないクライアントには送らないことを確かめます。動的クライアント登録のクライアントのように、`registrationMetadata` に `backchannel_logout_uri` を持つクライアントへも送ることを確かめます。2 つの送信が、どちらも答えを受け取る前に始まること（並べて送ること）を確かめます。1 件が失敗しても、ほかのクライアントへ送り、関数が投げず、送り直さないことと、クライアントを探す処理が投げても、ほかのクライアントへ送ることも確かめます。
- `client-metadata.test.ts` の `isAllowedBackchannelLogoutUri`：ポートとクエリを持つ公開されたホストの `https` の URI を通し、`http`、`localhost`、その下の名前、ループバック、私設、リンクローカル、IPv6 のループバックのアドレスを断ることを確かめます。相対 URI、フラグメント（空のフラグメントも）、userinfo、ほかのスキームは、開発用の設定でも断ることと、開発用の設定で `http`、`localhost`、私設のアドレスを通すことも確かめます。
- `feature.test.ts` の `backchannelLogout`：機能の `session.ended` が送信を終えてから空のオブジェクトを返すことを確かめます。ログアウトのエンドポイントにリクエストを送り、その応答が返った時点で、RP へのリクエストが一度送られていることも確かめます。
- `session-end.test.ts` の `endBrowserSession` と、`process-end-session-request.test.ts` の `processEndSessionRequest`：機能の `session.ended` が投げても、セッションは消え、ログアウトが終わることを確かめます。
- `logout-request.test.ts`：`buildLogoutRequestBody()` がトークンを `logout_token` に入れること、`isSuccessfulLogoutResponse()` が 200 と 204 を成功とし、ほかを失敗とすることを確かめます。

OIDF Conformance Suite の `oidcc-backchannel-rp-initiated-logout` は、Suite の `backchannel_logout_uri` に届いたリクエストの本文から `logout_token` を取り出し（`ExtractLogoutTokenFromBackchannelLogoutRequest`）、本文に `logout_token` のほかの値があれば警告します（`CheckForUnexpectedParametersInBackchannelLogoutRequest`）。
Suite は、`Cache-Control: no-store` を付けた 200 を返します。
バックチャネルのリクエストと `post_logout_redirect_uri` へのリダイレクトは、どちらが先に届いても、両方が届くのを待ってから検査し、その後の `prompt=none` の認可リクエストにエラーが返ることを確かめます。
打ち切り、失敗、送り直し、宛先の規則は検査しないので、Suite は案 A から案 E を見分けません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 7 の、ログアウトトークンを各 RP へ並列に送り、1 件ごとに 5 秒で打ち切り、失敗してもログアウトを完了させ、送信先を https に限り jwks_uri と同じ規則で localhost とプライベートアドレスを拒む案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`buildLogoutRequestBody()` と `isSuccessfulLogoutResponse()` を `packages/experimental` から同じ機能の `logout-request.ts` へ移したので、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
