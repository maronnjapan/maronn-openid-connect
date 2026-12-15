---
title: "OP のブラウザ状態の置き場所"
description: check_session_iframe が session_state を計算し直すときに読む OP のブラウザ状態を、どこにどんな値で置き、読めないときとログアウトのときに OP が何をするかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC Session Management 1.0 §3.2
  - OIDC Session Management 1.0 §5.1
  - OIDC Session Management 1.0 §3.1
focus: [ response, check, endSession ]
conformance:
  - oidcc-session-management-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

check_session_iframe が `session_state` を計算し直すときに読む「OP のブラウザ状態」を、どこに、どんな値で置くかを決めるためのページです。
ブラウザがサードパーティの Cookie を拒むと、RP のページに埋め込まれた OP の iframe からは、Cookie も Web Storage も読めないことがあります。
そのときに iframe が何を返すかと、ログアウトでブラウザ状態をどう変えるかも、置き場所と一緒に決まります。
3 つの案を比べたので、どれにするかを選んでください。
このケースの答えで、親の実装方針のブラウザ状態のコードと、ケース [check_session_iframe の応答](./check-session-iframe/) の、状態を読めないときの返事が決まります。

## 判断してほしいこと

- 「比べた案」の案 A、案 B、案 C のどれにするか。
- 案に無いやり方を知っていれば、そのやり方。

2026-12-15 に、会話で問い 9 として、いまの案 B の形を推して尋ねました。
その返事で、判断がつかないこと、サードパーティの Cookie を拒むブラウザで動かないところが気になること、ほかのやり方はないかが返されました。
同じ日に、ほかのやり方を調べた結果と、推す案を出し直した形（いまの案 A）を返しました。
答えはまだです。
答えを待つ間、`session-management` の機能のコード（ブラウザ状態の Cookie、iframe、`session_state`）は実装しません。

## いま見ているところ

図の 3 つの箱にまたがる判断です。
「認可レスポンスを返す」で、OP は `session_state` を返し、同じ応答でブラウザ状態を置きます。
「RP が check_session_iframe でセッションが変わったかを確かめる」で、OP の iframe がブラウザ状態を読み、`session_state` を計算し直します。
「セッションを終える」で、OP はブラウザ状態を変え、前に返した `session_state` が合わなくなるようにします。

親の実装方針 [check_session_iframe と session_state を出す](../) では、ブラウザ状態の値を `browserStateOf()` で作り、Cookie を `buildBrowserStateCookie()` で組み立て、ログアウトでは `session.ended` のフックとして呼ばれる `overwriteBrowserState()` が上書きの Cookie を返す計画です。
iframe のスクリプトは、`readCookie()` で Cookie を読みます。
どのコードも、このケースの案 A の形で書いています。

関わるケースは 2 つです。
[成功の応答に session_state を付ける](./session-state-in-response/) は、ブラウザ状態を入力の一つとして `session_state` を計算し、どの応答に付けるかを決めます。
ブラウザ状態がどの値かは、このケースで決めます。
[check_session_iframe の応答](./check-session-iframe/) は、iframe がメッセージのオリジンを確かめ、`changed` と `unchanged` を返すところを決めます。
Cookie を読めないときに何を返すかは、このケースで決めます。

## したこと

まだ合意していません。
推す案 A を、提案として書きます。

1. `session_state` を付けた成功の認可レスポンスに、ブラウザ状態の Cookie `oidc_browser_state` を付けます。属性は `Secure; SameSite=None; Path=/` で、`HttpOnly` は付けません。iframe のスクリプトが読むからです。
2. Cookie の値は `sid` ではありません。ブラウザのセッション ID から、`sid` と別の前置きを付けた SHA-256 で作る値です。同じセッションからは同じ値が出るので、ストアに値を保存しなくて済みます。
3. iframe は `document.cookie` から Cookie を読みます。Cookie が見えないときは、`changed` ではなく `error` を返します。
4. ログアウトのエンドポイントがセッションを終えたときは、Cookie を消さずに、新しい乱数の値で上書きします。Cookie が見えないのは iframe が読めないときだけになり、ログアウトは `changed` として RP に伝わります。

この形で、どこで何が起きるかは、次のとおりです。

- サードパーティの Cookie を許すブラウザ：ログインの後は `unchanged`、ログアウトの後は `changed` が返ります。調べた範囲では、Chrome は既定でサードパーティの Cookie を許しています。
- OP と RP を同じ登録可能ドメインに置いた配置（`op.example.com` と `app.example.com`）：iframe がサードパーティにならないので、どのブラウザでも同じに動きます。
- OIDF Conformance Suite のブラウザ（HtmlUnit）：この対応の調べで HtmlUnit のソースを読んだところ、SameSite とサードパーティの Cookie の制限を見ず、`document.cookie` が除くのは `HttpOnly` の Cookie だけでした。そのため、認定の検査も、上の 2 つと同じに動く見込みです。実際に走らせてはいません。
- Safari と Firefox の既定：調べた範囲では、iframe から Cookie が見えないので、`error` が返ります。RP は `prompt=none` で入り直さず、check_session_iframe ではログアウトを知れません。ログアウトは、バックチャネルの通知で知ることになります。ライブラリのドキュメントで、本番ではバックチャネルのログアウトを使うよう勧める計画です。

## 根拠

実装するのは、check_session_iframe が計算し直すときの入力のうち、OP のブラウザ状態の置き場所と値です。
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

- **案 A（推奨）**：Cookie に置き、Cookie が見えなければ iframe が `error` を返し、ログアウトでは消さずに新しい乱数の値で上書きする。値は `sid` ではなく、セッション ID から別に作る値にする。得るもの：Cookie を拒むブラウザでも、RP が `prompt=none` で入り直し続けることはない。Cookie が読めるブラウザでは、ログアウトが `changed` で伝わる。Cookie の値を、RP の持つ `sid` と突き合わせられない。認定の検査は、案 B と同じに通る見込み。失うもの：Safari と Firefox の既定では、RP はいつも `error` を受け、check_session_iframe でログアウトを知れない。エンドユーザーが OP の Cookie を消すと、RP は `changed` ではなく `error` を受ける。`error` を、条文が書く「形が正しくないメッセージ」より広い場面で返すので、`error` を自分の誤りとして扱う RP は、誤りを記録するかもしれない。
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
ログアウトのエンドポイントも、セッションが見つからないときは機能の `session.ended` を呼ばない計画です（[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の `endBrowserSession()`）。
そのため、次にログインして新しい Cookie が置かれるまで、iframe は前の `session_state` に `unchanged` を返します。

## 確かめ方

テストは、実装するときに書く予定です。
中身は、選ばれた案で変わります。

- `features/session-management/browser-state.test.ts`（新しいファイル）：案 A では、同じセッション ID から同じ値が出ること、値が `sessionIdClaimOf()` の `sid` と違うこと、Cookie に `HttpOnly` が無く `Secure; SameSite=None; Path=/` が付くこと、`overwriteBrowserState()` の Cookie が呼ぶたびに違う値で、`Max-Age=0` を持たないことを確かめます。案 B では、値が `sid` であることと、ログアウトの Cookie が `Max-Age=0` を持つことを確かめます。
- iframe のスクリプトのテスト：Cookie が無いときに、案 A では `error` を、案 B では `changed` を返すことを確かめます。スクリプトをどの仕組みで動かして確かめるかは、まだ決めていません。
- Next.js の同じファイルにも、同じテストを置きます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-rp-initiated-logout`：ログインの後、Suite のページの iframe が、OP の iframe に `client_id` と `session_state` を空白でつないで送り、`unchanged` が返ることを確かめます。ログアウトの後は、同じ古い `session_state` を送り、`changed` が返ることを確かめます。`error` が返ると落ちます。案 A では上書きした値で、案 B では空の値で計算し直すので、どちらも `changed` になります。案 C では、このモジュールを走らせません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。サードパーティのクッキーを拒むブラウザでは動かない点を気にしてほかのやり方を尋ね、改めて出した案 A（クッキーを使い、見えないときは error を返し、ログアウトでは上書きし、値に sid を使わない）の条件の説明を受けて、その条件なら推奨の案 A でよいと答えた。

## 経緯

- この対応の PR で、記録を足した。
- 2026-12-15 に問い 9 で推した形（いまの案 B）に、サードパーティの Cookie を拒むブラウザで動かないところが気になると返され、同じ日に案 A を出し直した。
