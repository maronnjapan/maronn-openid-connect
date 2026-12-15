---
title: "OP のブラウザ状態の置き場所"
description: check_session_iframe が session_state を計算し直すときに読む OP のブラウザ状態を、どこにどんな値で置き、読めないときとログアウトのときに OP が何をするかを決めたケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Session Management 1.0 §3.2
  - OIDC Session Management 1.0 §5.1
  - OIDC Session Management 1.0 §3.1
focus: [ response, check, endSession ]
tests:
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › browserStateOf › should be the SHA-256 of the session id with the browser-state prefix, in base64url'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › browserStateOf › should give the same value for the same session id'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › browserStateOf › should differ from the session id and from the sid of the session'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › buildBrowserStateCookie › should build a cookie scripts can read on every site, without HttpOnly or Max-Age'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › sessionStateResponseOf › should set the browser state of the session in the cookie'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › overwriteBrowserState › should overwrite the browser state cookie with a value rather than delete it'
  - 'apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts › overwriteBrowserState › should write a new random value every time'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error when the page cannot read the browser state cookie'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer changed when the browser state cookie holds another value'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should have the iframe answer unchanged for the session, then changed once the logout endpoint ended it'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/page.test.ts › authorizePage › Authorization response › should set the browser state cookie on the redirect back to the client'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/browser-state.test.ts › browserStateOf › should differ from the session id and from the sid of the session'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/browser-state.test.ts › buildBrowserStateCookie › should build a cookie scripts can read on every site, without HttpOnly or Max-Age'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/browser-state.test.ts › overwriteBrowserState › should overwrite the browser state cookie with a value rather than delete it'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error when the page cannot read the browser state cookie'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/feature.test.ts › sessionManagement › should have the iframe answer unchanged for the session, then changed once the session ended'
  - 'tests/e2e/specs/session-management.spec.ts › Session Management (Session Management 1.0) › should put session_state into the authorization response and set the browser state cookie that scripts can read'
  - 'tests/e2e/specs/session-management.spec.ts › Session Management (Session Management 1.0) › should answer unchanged from the check_session_iframe while the session lasts, and changed after the logout'
conformance:
  - oidcc-session-management-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

check_session_iframe が `session_state` を計算し直すときに読む「OP のブラウザ状態」を、どこに、どんな値で置くかを決めたページです。
ブラウザがサードパーティの Cookie を拒むと、RP のページに埋め込まれた OP の iframe からは、Cookie も Web Storage も読めないことがあります。
そのときに iframe が何を返すかと、ログアウトでブラウザ状態をどう変えるかも、置き場所と一緒に決めました。
3 つの案を比べ、人が選んだ案 A のとおりに実装しました。
読むと、実装した置き場所と、ほかの案とやり方を採らなかった理由が分かります。
このケースで選んだ案が、親の実装方針のブラウザ状態のコードと、ケース [check_session_iframe の応答](../check-session-iframe/) の、状態を読めないときの返事を決めています。
読んだ後は、そのケースへ進んでください。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 9 として尋ねました。
最初に推した形（いまの案 B）に、判断がつかないこと、サードパーティの Cookie を拒むブラウザで動かないところが気になること、ほかのやり方はないかが返されました。
同じ日に、ほかのやり方を調べた結果と、推す案を出し直した形（いまの案 A）を返し、人が案 A を選びました。
その案 A のとおりに実装しました。
読み返して、「したこと」の実装が、合意したときの理解と合っているかを確かめてください。

次の点は、合意の前のこの記録には書いていませんでした。
実装のときに「したこと」へ足したので、これでよいかを確かめてください。

- ブラウザ状態の Cookie には `Max-Age` を付けず、セッションの Cookie `session_id` と同じく、ブラウザを閉じるまで残す。
- 値は、`browser-state:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字にする。

合意のときに「走らせてはいない」と書いた認定の検査は、実装の後に手元で走らせ、通りました（「確かめ方」）。

## いま見ているところ

図の 3 つの箱にまたがる判断です。
「認可レスポンスを返す」で、OP は `session_state` を返し、同じ応答でブラウザ状態を置きます。
「RP が check_session_iframe でセッションが変わったかを確かめる」で、OP の iframe がブラウザ状態を読み、`session_state` を計算し直します。
「セッションを終える」で、OP はブラウザ状態を変え、前に返した `session_state` が合わなくなるようにします。

親の実装方針 [check_session_iframe と session_state を出す](../) では、`browser-state.ts` の `browserStateOf()` がブラウザ状態の値を作り、`buildBrowserStateCookie()` が Cookie を組み立てます。
`session.authorizationResponse` のフックとして呼ばれる `sessionStateResponseOf()` が、成功の認可レスポンスにその Cookie を付けます。
ログアウトでは、`session.ended` のフックとして呼ばれる `overwriteBrowserState()` が、上書きの Cookie を返します。
iframe のスクリプトは、`readCookie()` で Cookie を読みます。
どのコードも、このケースで人が選んだ案 A の形です。

関わるケースは 2 つです。
[成功の応答に session_state を付ける](../session-state-in-response/) は、ブラウザ状態を入力の一つとして `session_state` を計算し、どの応答に付けるかを決めます。
ブラウザ状態がどの値かは、このケースで決めます。
[check_session_iframe の応答](../check-session-iframe/) は、iframe がメッセージのオリジンを確かめ、`changed` と `unchanged` を返すところを決めます。
Cookie を読めないときに何を返すかは、このケースで決めます。

## したこと

人が選んだ案 A を、次のとおり実装しました。

1. `session_state` を付けた成功の認可レスポンスに、ブラウザ状態の Cookie `oidc_browser_state` を付けました（`sessionStateResponseOf()`）。属性は `Secure; SameSite=None; Path=/` で、`HttpOnly` は付けていません。iframe のスクリプトが読むからです。`Max-Age` も付けず、セッションの Cookie `session_id` と同じく、ブラウザを閉じるまで残します（`buildBrowserStateCookie()`）。
2. Cookie の値は `sid` ではありません。`browser-state:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字です（`browserStateOf()`）。`sid` は `sid:` を前に付けて計算するので、別の値になります。同じセッションからは同じ値が出るので、ストアに値を保存していません。
3. iframe のスクリプトは、`readCookie()` で `document.cookie` から Cookie を読みます。Cookie が見えないときは、`changed` ではなく `error` を返します。
4. ログアウトのエンドポイントがセッションを終えたときは、Cookie を消さずに、32 バイトの乱数を base64url で表した新しい値で上書きします（`overwriteBrowserState()`）。Cookie が見えないのは iframe が読めないときだけになり、ログアウトは `changed` として RP に伝わります。

この形で、どこで何が起きるかは、次のとおりです。

- サードパーティの Cookie を許すブラウザ：ログインの後は `unchanged`、ログアウトの後は `changed` が返ります。調べた範囲では、Chrome は既定でサードパーティの Cookie を許しています。E2E のテストは、Chromium でこの順の返事を確かめています。
- OP と RP を同じ登録可能ドメインに置いた配置（`op.example.com` と `app.example.com`）：iframe がサードパーティにならないので、どのブラウザでも同じに動きます。
- OIDF Conformance Suite のブラウザ（HtmlUnit）：この対応の調べで HtmlUnit のソースを読んだところ、SameSite とサードパーティの Cookie の制限を見ず、`document.cookie` が除くのは `HttpOnly` の Cookie だけでした。実装の後に手元で認定の検査を走らせ、ログインの後に `unchanged`、ログアウトの後に `changed` が返って通りました。
- Safari と Firefox の既定：調べた範囲では、iframe から Cookie が見えないので、`error` が返ります。RP は `prompt=none` で入り直さず、check_session_iframe ではログアウトを知れません。ログアウトは、バックチャネルの通知で知ることになります。ライブラリのドキュメント（`docs/library-document/src/content/docs/experimental/session-management.md` の「既知の制約」）に、本番では Back-Channel Logout を併用するよう書きました。

## 根拠

実装したのは、check_session_iframe が計算し直すときの入力のうち、OP のブラウザ状態の置き場所と値です。
これを決めるには、次の 4 つを仕様で確かめる必要がありました。

1. ブラウザ状態を、どこに置けるか
2. Cookie に置くなら、どんな属性と値にするか
3. ログアウトのとき、ブラウザ状態をどう変えるか
4. iframe がブラウザ状態を読めないとき、何を返すか

**なぜこの条文を引くか**：OP の iframe の振る舞いは §3.2 が定めていて、iframe が何を読んで計算し直すかも、そこに書かれています。
置き場所に選ぶ余地があるかを確かめるために引きます。

> The OP iframe has access to User Agent state at the OP (in a cookie
> or in HTML5 storage) that it uses to calculate and compare with the
> OP session state that was passed by the RP. The OP iframe MUST
> recalculate it from the previously obtained Client ID, the source
> origin URL (from the postMessage), and the current OP User Agent
> state.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：iframe は、Client ID、メッセージの送り主のオリジン、いまのブラウザ状態から、値を計算し直さなければなりません（MUST）。
ブラウザ状態の置き場所には、Cookie と HTML5 のストレージが例に挙がっていて、どちらにするかは決めていません。

**なぜこの条文を引くか**：同じ §3.2 は、Cookie に置くときの注意を書いています。
Cookie の属性と値を決めるために引きます。

> If a cookie is used to maintain the OP User Agent state, the HttpOnly
> flag likely cannot be set for this cookie because it needs to be
> accessed from JavaScript. Therefore, information that can be used
> for identifying the user should not be put into the cookie, as it
> could be read by unrelated JavaScript.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：iframe のスクリプトが読むので、Cookie には `HttpOnly` を付けられません。
いまのセッションの Cookie `session_id` は `HttpOnly` かつ `SameSite=Lax` なので（`apps/hono/src/oidc-provider/cookies.ts` の `buildSessionCookie()`）、iframe からは読めず、別の Cookie が要ります。
`SameSite=Lax` の Cookie は、ほかのサイトのページに埋め込まれた iframe には渡らないので、新しい Cookie は `SameSite=None` にします。
値には、エンドユーザーを見分けるのに使える情報を入れないよう書かれています。
小文字の should not なので、MUST や SHOULD の強さではありませんが、従わない理由もありません。
`sid` は ID Token と logout token で RP に渡る値なので、`sid` を入れると、関係のないスクリプトが Cookie の値を RP の持つ `sid` と突き合わせられます。
セッション ID は `session_id` の Cookie の値そのもので秘密なので、そのままは入れられません。
案 A は、どちらでもない値を入れます。

**なぜこの条文を引くか**：§3.2 は、ブラウザ状態をいつ変えるかも書いています。
ログアウトのときの扱いを決めるために、その段落を引きます。

> The OP User Agent state is typically going to be stored in a cookie
> or HTML5 local storage. It is origin bound to the Authorization
> Server. It captures meaningful events such as logins, logouts,
> change of user, change of authentication status for Clients being
> used by the End-User, etc. Thus, the OP SHOULD update the value of
> the User Agent state in response to such meaningful events. As a
> result, the next call to check_session() after such an event will
> return the value "changed". It is RECOMMENDED that the OP not update
> the User Agent state too frequently in the absence of meaningful
> events so as to spare excessive network traffic at the Client in
> response to spurious "changed" events.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：ログアウトは、ブラウザ状態を変えるべき出来事（SHOULD）に挙がっていて、変えると、次の確認で `changed` が返ります。
変え方は決めていないので、消す（案 B）ことも、別の値で上書きする（案 A）こともできます。
意味のある出来事が無いのに変えすぎないことも勧められています（RECOMMENDED）。
案 A と案 B は、同じセッションからは同じ値を作るので、ログインとログアウトのほかでは値が変わりません。

**なぜこの条文を引くか**：サードパーティの Cookie を拒むブラウザでの振る舞いは、§5.1 が扱っています。
問い 9 の返事で気になると返された点を、仕様がどう見ているかを確かめるために、節の全体を引きます。

> Note that at the time of this writing, some User Agents (browsers)
> are starting to block access to third-party content by default to
> block some mechanisms used to track the End-User's activity across
> sites. Specifically, the third-party content being blocked is
> website content with an origin different that the origin of the
> focused User Agent window. Site data includes cookies and any web
> storage APIs (sessionStorage, localStorage, etc.).
>
> This can prevent the ability for notifications from the OP at the RP
> from being able to access the RP's User Agent state to implement
> local logout actions. In particular, cookies and web storage APIs
> may not be available in the OP frame loaded in the RP context. The
> side effect here is that, depending on the used mechanism (cookies or
> web storage), the data needed to recalculate "session_state" might
> not be available. Cookie based implementations might then return
> "changed" for every single call, resulting in infinite loops of
> re-authentications. Therefore, deployments of this specification are
> recommended to include defensive code to detect this situation, and
> if possible, notify the End-User that the requested RP logouts could
> not be performed. The details of the defensive code needed are
> beyond the scope of this specification; it may vary per User Agent
> and may vary over time, as the User Agent tracking prevention
> situation is fluid and continues to evolve.
>
> OpenID Connect Back-Channel Logout 1.0 [OpenID.BackChannel] is not
> known to be affected by these developments.
>
> — OIDC Session Management 1.0 §5.1

**この条文から決まること**：RP のページに埋め込まれた OP の iframe では、Cookie も Web Storage（`sessionStorage`、`localStorage`）も使えないことがあると、仕様自身が書いています。
置き場所を Cookie から Web Storage に変えても、この問題は避けられません。
Cookie で実装した OP は、そのとき毎回 `changed` を返し、RP の入り直しが限りなく続くおそれがあります。
そのため、この状態を見つける防御のコードを入れることが勧められていますが、どんなコードにするかは仕様の範囲の外とされています。
バックチャネルのログアウトは、この影響を受けないとされています。

**なぜこの条文を引くか**：防御のコードで iframe が何を返せば RP の入り直しが止まるかは、RP の iframe の振る舞いを定める §3.1 に書かれています。

> The received data will either be "changed" or "unchanged" unless the
> syntax of the message sent was determined by the OP to be malformed,
> in which case the received data will be "error". Upon receipt of
> "changed", the RP MUST perform re-authentication with "prompt=none"
> to obtain the current session state at the OP. Upon receipt of
> "error", the RP MUST NOT perform re-authentication with
> "prompt=none", so as to not cause potential infinite loops that
> generate network traffic to the OP.
>
> — OIDC Session Management 1.0 §3.1

**この条文から決まること**：RP は、`changed` を受けたら `prompt=none` で入り直さなければならず（MUST）、`error` を受けたら入り直してはなりません（MUST NOT）。
iframe が Cookie を読めないときに `error` を返せば、RP の入り直しは止まります。
ただし、この条文が `error` を返すとしているのは、送られたメッセージの形が正しくないときです。
Cookie を読めないときに `error` を返すのは、条文が書く使い方より広く、§5.1 が仕様の範囲の外とした防御のコードとして使うことになります。

引いた条文を合わせて読むと、ブラウザ状態の置き場所と値、ログアウトでの変え方、読めないときの返事は、どれも仕様が決めていません。
サードパーティの Cookie を拒むブラウザでは、どの置き場所でも iframe が状態を読めないことがあると §5.1 が認め、防御のコードを OP に任せています。
そのため、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：Cookie に置き、Cookie が見えなければ iframe が `error` を返し、ログアウトでは消さずに新しい乱数の値で上書きする。値は `sid` ではなく、セッション ID から別に作る値にする。得るもの：Cookie を拒むブラウザでも、RP が `prompt=none` で入り直し続けることはない。Cookie が読めるブラウザでは、ログアウトが `changed` で伝わる。Cookie の値を、RP の持つ `sid` と突き合わせられない。認定の検査は、実装の後に走らせて通った。失うもの：Safari と Firefox の既定では、RP はいつも `error` を受け、check_session_iframe でログアウトを知れない。エンドユーザーが OP の Cookie を消すと、RP は `changed` ではなく `error` を受ける。`error` を、条文が書く「形が正しくないメッセージ」より広い場面で返すので、`error` を自分の誤りとして扱う RP は、誤りを記録するかもしれない。
- **案 B（最初に推した形）**：Cookie に置き、値を `sid` にし、ログアウトでは Cookie を消す（`Max-Age=0`）。Cookie が見えなければ、空の値で計算し直す。得るもの：形がいちばん単純で、OP の Cookie を消したときも `changed` が伝わる。失うもの：Cookie を拒むブラウザでは毎回 `changed` が返り、RP が `prompt=none` で入り直し続けるおそれがある（§5.1 の限りない入り直し）。RP に渡る `sid` を、OP のオリジンのどのスクリプトからも読める。
- **案 C**：Session Management を実装せず、RP-Initiated Logout、Front-Channel Logout、Back-Channel Logout の 3 つで認定を受ける。得るもの：`HttpOnly` でない Cookie も、ブラウザによって振る舞いが変わる iframe も OP に入らない。失うもの：Session OP の認定は取れず、4 つすべてを取るというこの対応の目的に届かない。この実装方針とケースは、すべて取り下げる。

問い 9 の返事を受けて、Cookie を拒むブラウザでも check_session_iframe を動かせるやり方を探しましたが、見つかりませんでした。
調べた範囲で、採れなかったやり方と理由は次のとおりです。

- `localStorage` に置く：サードパーティの iframe の `localStorage` は、トップレベルのサイトごとに分けられます（Chrome も同じです）。OP のページでログインしたときに書いた値は、RP のページに埋め込まれた iframe からは読めません。上に引いた §5.1 も、Web Storage を使えないことがあると書いています。
- Partitioned 属性の Cookie（CHIPS）に置く：この Cookie も、置いたときのトップレベルのサイトごとに分けて保存されます。OP のページでログインしたときに置いた値は、RP のページの iframe からは読めません。
- Storage Access API で、iframe から OP の Cookie を使う許可を求める：許可を求めるには、iframe の中でエンドユーザーがクリックする必要があります。check_session_iframe は見えない iframe なので、クリックできません。
- iframe から OP のサーバーへ問い合わせ、`HttpOnly` のセッションの Cookie で状態を答える：問い合わせにも OP の Cookie が付かないので、同じところで止まります。
- OP と RP を同じ登録可能ドメインに置く（`op.example.com` と `app.example.com`）：iframe がサードパーティにならないので、どのブラウザでも動きます。ただし、これは OP と RP を置く人が決める配置で、OP の実装では選べません。案 A でも、このように置けば、`error` ではなく `changed` と `unchanged` が返ります。

同じ制限は、フロントチャネルのログアウトの RP の側にもあります。
RP のログアウトの URI を開く iframe には、RP の Cookie が付かないことがあります。
問い 8 で `iss` と `sid` をいつも付けると決めたので、RP は Cookie が無くても、`sid` でサーバーの側のセッションを終えられます。
バックチャネルのログアウトは、§5.1 の最後の文のとおり、この影響を受けません。

どの案でも、ストアでセッションの期限が切れたときは、ブラウザ状態の Cookie は書き換わりません。
ログアウトのエンドポイントも、セッションが見つからないときは機能の `session.ended` を呼びません（[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の `endBrowserSession()`）。
そのため、次にログインして新しい Cookie が置かれるまで、iframe は前の `session_state` に `unchanged` を返します。

## 確かめ方

次のテストで確かめています。

- `apps/hono/src/oidc-provider/features/session-management/browser-state.test.ts`：`browserStateOf` の 3 つのテストは、値が `browser-state:` を前に付けたセッション ID の SHA-256 を base64url で表した値であること、同じセッション ID から同じ値が出ること、値がセッション ID とも `sid` とも違うことを確かめます。`buildBrowserStateCookie` のテストは、Cookie が `oidc_browser_state=<値>; Secure; SameSite=None; Path=/` で、`HttpOnly` と `Max-Age` を持たないことを確かめます。`sessionStateResponseOf` の「should set the browser state of the session in the cookie」は、応答の Cookie がそのセッションのブラウザ状態であることを確かめます。`overwriteBrowserState` の 2 つのテストは、上書きの Cookie が 43 文字の値を持ち、`Max-Age=0` で消すのではないこと、呼ぶたびに違う値になることを確かめます。
- `check-session-iframe.test.ts` の `receive` のテスト：Cookie が無いときに `error` を返すこと、Cookie が別の値のときに `changed` を返すことを、スクリプトの関数を、作り物の `window`、`document`、`XMLHttpRequest` の上で動かして確かめます。
- `feature.test.ts` の「should have the iframe answer unchanged for the session, then changed once the logout endpoint ended it」：認可レスポンスで置いた Cookie では `unchanged` が、ログアウトのエンドポイントがセッションを終えて上書きした Cookie では `changed` が返ることを確かめます。
- `endpoints/authorize/page.test.ts` の「should set the browser state cookie on the redirect back to the client」：認可エンドポイントのリダイレクトに、ブラウザ状態の Cookie が付くことを確かめます。
- Next.js の `apps/nextjs/src/app/_oidc-provider/features/session-management/` にも、同じ中身のテストを置きました。
- E2E の `tests/e2e/specs/session-management.spec.ts`：認可レスポンスの後に、ブラウザに置かれた `oidc_browser_state` が `HttpOnly` でなく、`Secure`、`SameSite=None`、`Path=/` で、ブラウザを閉じるまで残る Cookie であり、値が 43 文字であることを確かめます。もう一つのテストは、iframe がログインの後に `unchanged`、ログアウトの後に `changed` を返すことを、Chromium で確かめます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-rp-initiated-logout`：ログインの後、Suite のページの iframe が、OP の iframe に `client_id` と `session_state` を空白でつないで送り、`unchanged` が返ることを確かめます。ログアウトの後は、同じ古い `session_state` を送り、`changed` が返ることを確かめます。`error` が返ると落ちます。実装の後に、Hono の Cloudflare のサンプルで、6 つのレスポンスタイプのそれぞれについて手元で走らせ、どれも通りました。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。サードパーティのクッキーを拒むブラウザでは動かない点を気にしてほかのやり方を尋ね、改めて出した案 A（クッキーを使い、見えないときは error を返し、ログアウトでは上書きし、値に sid を使わない）の条件の説明を受けて、その条件なら推奨の案 A でよいと答えた。

## 経緯

- PR #320 で、記録を足し、実装した。
- 2026-12-15 に問い 9 で推した形（いまの案 B）に、サードパーティの Cookie を拒むブラウザで動かないところが気になると返され、同じ日に案 A を出し直した。
