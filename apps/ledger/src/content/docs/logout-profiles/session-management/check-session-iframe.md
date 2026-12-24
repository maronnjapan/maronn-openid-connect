---
title: "check_session_iframe の応答"
description: RP のページに埋め込まれた OP の iframe が、postMessage で届いた client_id と session_state に、どのオリジンへ何を返すかと、ディスカバリに載せる check_session_iframe の URL を、条文から決めて実装したケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Session Management 1.0 §3.2
  - OIDC Session Management 1.0 §3.3
focus: [ check, discovery ]
tests:
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer unchanged to the origin of the message for the session_state of the browser state cookie'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer changed when the browser state cookie holds another value'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer changed to a session_state computed for another client'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should read a client_id with spaces up to the last space of the message'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error to %s without asking the provider'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error when the provider answers that the origin is not one of the client'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should ask the provider at the origin path below the page with client_id and the origin of the message'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should ask the provider once for each client and origin'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should keep the answer that the origin is not one of the client'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error and ask again next time when the provider gives neither 204 nor 403'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer nothing to a message without a window to answer'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should not throw when the window of the message refuses the answer'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › sha256Hex › should compute the SHA-256 crypto.subtle computes for %s'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › sha256Hex › should compute the hash of the session_state computeSessionState() computes'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_SCRIPT › should listen to the message event of the window with receive()'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_SCRIPT › should be written without %s'
  - 'apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_PAGE_HTML › should hold the script inline, as the only script of the page'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.test.ts › checkMessageOrigin › should accept %s'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.test.ts › checkMessageOrigin › should reject %s'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/steps/render-check-session-page.test.ts › renderCheckSessionPage › should return the page of the check_session_iframe'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.test.ts › checkSessionRoute › should answer the page of the check_session_iframe, which any site may frame and no cache may keep'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.test.ts › checkSessionRoute › should answer 204 to the origin of a redirect_uri of the client'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.test.ts › checkSessionRoute › should answer 403 to an origin that is no redirect_uri of the client'
  - 'apps/hono/src/oidc-provider/features/session-management/endpoints/check-session/page.test.ts › checkSessionRoute › should answer 403 for a client that is not registered'
  - 'apps/hono/src/oidc-provider/features/session-management/request.test.ts › originCheckInputOf › should take client_id and origin out of the query'
  - 'apps/hono/src/oidc-provider/features/session-management/request.test.ts › originCheckInputOf › should take the first of repeated parameters'
  - 'apps/hono/src/oidc-provider/features/session-management/request.test.ts › originCheckInputOf › should give null for parameters the query does not have'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should advertise the check_session_iframe on the issuer'
  - 'apps/hono/src/oidc-provider/features/session-management/feature.test.ts › sessionManagement › should have the iframe answer unchanged for the session, then changed once the logout endpoint ended it'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should answer the metadata of the provider and its enabled features on the configured issuer'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should build the issuer and every endpoint on another configured issuer'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer unchanged to the origin of the message for the session_state of the browser state cookie'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error to %s without asking the provider'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/check-session-iframe.test.ts › CHECK_SESSION_FUNCTIONS › receive › should answer error when the provider answers that the origin is not one of the client'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.test.ts › checkMessageOrigin › should accept %s'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.test.ts › checkMessageOrigin › should reject %s'
  - 'apps/nextjs/src/app/_oidc-provider/features/session-management/feature.test.ts › sessionManagement › should advertise the check_session_iframe on the issuer'
  - 'apps/nextjs/src/app/(session-management)/session/check/route.test.ts › GET /session/check › should answer the page of the check_session_iframe, which any site may frame and no cache may keep'
  - 'apps/nextjs/src/app/(session-management)/session/check/origin/route.test.ts › GET /session/check/origin › should answer 204 to the origin of a redirect_uri of the client, which no cache may keep'
  - 'apps/nextjs/src/app/(session-management)/session/check/origin/route.test.ts › GET /session/check/origin › should answer 403 to an origin that is no redirect_uri of the client'
  - 'apps/nextjs/src/app/(session-management)/session/check/origin/route.test.ts › GET /session/check/origin › should answer 403 for a client that is not registered'
  - 'tests/e2e/specs/session-management.spec.ts › Session Management (Session Management 1.0) › should answer unchanged from the check_session_iframe while the session lasts, and changed after the logout'
  - 'tests/e2e/specs/session-management.spec.ts › Session Management (Session Management 1.0) › should answer error to a message from an origin that is not one of a redirect_uri of the client'
conformance:
  - oidcc-session-management-discovery-endpoint-verification
  - oidcc-session-management-rp-initiated-logout
prs: [320]
---

## このページを読む目的

OP の iframe（check_session_iframe）が、RP の iframe から届いたメッセージに何を返すかと、その URL をディスカバリでどう知らせるかを、条文から辿るためのページです。
読むと、iframe のスクリプトとサーバーのルートが、どのメッセージに何を返すようになったかと、それを確かめたテストが分かります。
このケースは、[check_session_iframe と session_state を出す](../) の 4 つのケースの最後です。
読んだ後は、ここまでの機能を認定の計画で確かめる次の実装方針、[ログアウトの認定計画を手元と CI で走らせる](../../conformance/) へ進んでください。

## 判断してほしいこと

このケースは、仕様どおりと見立て、合意を待たずに実装しました。
iframe がブラウザ状態の Cookie を読めないときの返事は、このケースではなく、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) で人が選んだ案 A のとおり、`error` にしました。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- メッセージの送り主のオリジンが、そのクライアントの登録した redirect_uri のどれかのオリジンと一致しなければ、計算せずに `error` を返すこと。仕様は、期待するオリジンが何かを書いていません。redirect_uri のオリジンにしたのは、OP が `session_state` をそのオリジンで計算するからです。選ぶ余地があると考えるなら返してください。
- メッセージの形が正しくないとき（文字列でない、空白が無い、`client_id` が空、`session_state` に `.` が無いか 2 つ以上ある、`.` の前か後ろが空）に `error` を返すこと。
- 計算し直した値と送られた値が違えば `changed` を、同じなら `unchanged` を返すこと。
- 返事を、`e.source.postMessage(返事, e.origin)` で、送り主のオリジンにだけ送ること。
- ディスカバリに、`check_session_iframe` として、issuer の下の URL（`${issuer}/session/check`）を載せること。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「RP が check_session_iframe でセッションが変わったかを確かめる」です。
RP は、自分のページに OP の iframe と RP の iframe を埋め込み、RP の iframe から OP の iframe へ、`client_id` と `session_state` を空白でつないだ文字列を `postMessage` で送ります。
親の実装方針の「check_session_iframe を、2 つのステップを持つエンドポイントにした」と「iframe のスクリプトを ES5 で書き、SHA-256 を埋め込んだ」で示した、スクリプトの `receive()` と、サーバーの `checkMessageOrigin()` のステップから出てきた検討です。
`receive()` は、メッセージを `client_id` と `session_state` に分け、送り主のオリジンを OP のサーバーに確かめ、ブラウザ状態の Cookie を読んで計算し直し、返事を送ります。
サーバーの側は、`check-session` のエンドポイントで、ページを返す `renderCheckSessionPage()` と、オリジンを確かめる `checkMessageOrigin()` の 2 つのステップに分けました。

2 つ目は「ディスカバリ」です。
機能の `discovery` が、iframe の URL を `check_session_iframe` として載せます。

関わるケースは 2 つです。
iframe が計算し直す値の形と入力は、ケース [成功の応答に session_state を付ける](../session-state-in-response/) がサーバーの側で決めていて、iframe は同じ式で計算します。
Cookie を読めないときの返事は、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) が決めました。

## したこと

`session-management` の機能を有効にした OP は、次のようにします。

- `GET /session/check` で、iframe のページを返します。ページは、`message` の受け口を持つスクリプトだけを、ページの中に持ちます。どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けません。`Cache-Control: no-store` を付けます。
- 受け口の `receive()` は、届いた文字列を最後の空白で `client_id` と `session_state` に分け、`session_state` の `.` の後をソルトとします。文字列でない、空白が無い、`client_id` が空、`session_state` の `.` が 1 つでない、`.` の前か後ろが空のときは、サーバーに尋ねずに `error` を返します。
- 次に、ページのパスの下の `GET /session/check/origin?client_id=…&origin=…` で、送り主のオリジン（`e.origin`）が、そのクライアントの redirect_uri のどれかのオリジンと一致するかを、OP のサーバーに確かめます。サーバーの `checkMessageOrigin()` は、redirect_uri ごとに `originOf()` でオリジンを求め、文字列として比べます。一致すれば 204 を、登録されていないクライアント、一致しないオリジン、`client_id` か `origin` が無いか空のときは 403 を返します。どちらの答えにも `Cache-Control: no-store` を付けます。
- iframe は、403 なら `error` を返します。204 か 403 の答えは、同じクライアントとオリジンについて iframe の中で覚え、次からは尋ねません。204 でも 403 でもない答え（サーバーの誤りなど）には `error` を返し、答えを覚えずに次も尋ねます。
- オリジンが合えば、ブラウザ状態の Cookie を `readCookie()` で読み、`client_id`、送り主のオリジン、ブラウザ状態、ソルトから、サーバーと同じ式で値を計算し直します。送られた値と同じなら `unchanged` を、違えば `changed` を返します。Cookie を読めないときは `error` を返します。
- SHA-256 は、スクリプトの中の `sha256Hex()` で同期に計算します。スクリプトは ES5 で書き、`let`、`const`、アロー関数、テンプレートリテラルなどを使いません。OIDF Conformance Suite のブラウザ（HtmlUnit）が新しい構文をどこまで動かせるかを、確かめていなかったからです。
- 返事は、`e.source.postMessage(返事, e.origin)` で送ります。`e.source` の無いメッセージには返さず、`postMessage` が投げても受け口は止まりません。
- ディスカバリの文書に、`check_session_iframe` として `${issuer}/session/check` を載せます。iframe は issuer と同じオリジンから返るので、RP の iframe は、issuer のオリジンから届いた返事だけを受け取れば済みます。
- Next.js では、同じページとオリジンの確認を、`app/(session-management)/session/check/route.ts` と `app/(session-management)/session/check/origin/route.ts` のルートで返します。

## 根拠

実装したのは、iframe のスクリプトの `message` の受け口と、ディスカバリの項目です。
これを決めるには、次の 4 つを仕様で確かめる必要がありました。

1. どのオリジンからのメッセージを受け付けるか
2. メッセージをどう読み、何を返すか
3. 返事をどこへ送るか
4. iframe の URL を、ディスカバリでどう知らせるか

**なぜこの条文を引くか**：OP の iframe の振る舞いは §3.2 が定めていて、その最初の段落に、受け付けるオリジンの定めがあります。

> The RP also loads an invisible OP iframe into itself from the OP's
> "check_session_iframe". The RP MUST assign an "id" attribute to the
> iframe so that it can address it, as described above. The OP iframe
> MUST enforce that the caller is from an expected origin. It MUST
> reject postMessage requests from any other source origin to prevent
> cross-site scripting attacks.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：OP の iframe は、呼び出し元が期待するオリジンかを確かめなければならず（MUST）、ほかのオリジンからのメッセージを拒まなければなりません（MUST）。
確かめることは仕様が決めていますが、どのオリジンを期待するかは書いていません。
この OP は、そのクライアントの redirect_uri のオリジンを期待します。
`session_state` は redirect_uri のオリジンで計算するので（ケース [成功の応答に session_state を付ける](../session-state-in-response/)）、ほかのオリジンから届いた値は、計算し直しても合わないからです。
iframe は、ページを読み込むときには、どのクライアントのメッセージが届くかを知りません。
そのため、メッセージごとに OP のサーバーへ確かめます。

**なぜこの条文を引くか**：メッセージの形と、返す 3 つの値は、同じ §3.2 の続きに書かれています。
受け口がメッセージをどう読み、何を返すかを決めるために、続く 3 つの段落を引きます。

> As specified in Section 3.1, the postMessage from the RP iframe
> delivers the following concatenation as the data:
>
> o  Client ID + " " + Session State
>
> The OP iframe has access to User Agent state at the OP (in a cookie
> or in HTML5 storage) that it uses to calculate and compare with the
> OP session state that was passed by the RP. The OP iframe MUST
> recalculate it from the previously obtained Client ID, the source
> origin URL (from the postMessage), and the current OP User Agent
> state. The session state includes all of this information for
> privacy reasons, so that different clients active in the same User
> Agent have distinct session state values.
>
> If the postMessage received is syntactically malformed in such a way
> that the posted Client ID and origin URL cannot be determined or are
> syntactically invalid, then the OP iframe SHOULD postMessage the
> string "error" back to the source. If the received value and the
> calculated value do not match, then the OP iframe MUST postMessage
> the string "changed" back to the source. If it matched, then it MUST
> postMessage the string "unchanged".
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：メッセージは、Client ID と Session State を空白でつないだ文字列です。
iframe は、Client ID、メッセージの送り主のオリジン、いまのブラウザ状態から計算し直さなければなりません（MUST）。
計算し直した値が合わなければ `changed` を、合えば `unchanged` を返さなければなりません（MUST）。
Client ID とオリジンが読めない、形の正しくないメッセージには、`error` を返すべきです（SHOULD）。
返さないと、RP の iframe は答えを受け取れず、返して失うものも無いので、`error` を返します。

**なぜこの条文を引くか**：§3.2 は、続けて OP の iframe の例のコードを示しています。
規範ではありませんが、メッセージの分け方、拒んだオリジンへの返事、返事の宛先を、この例に合わせるために引きます。

> Following is non-normative example pseudo-code for the OP iframe:
>
>     window.addEventListener("message", receiveMessage, false);
>
>     function receiveMessage(e){ // e.data has client_id and session_state
>
>       var client_id = e.data.substr(0, e.data.lastIndexOf(' '));
>       var session_state = e.data.substr(e.data.lastIndexOf(' ') + 1);
>       var salt = session_state.split('.')[1];
>
>       // if message is syntactically invalid
>       //     postMessage('error', e.origin) and return
>
>       // if message comes an unexpected origin
>       //     postMessage('error', e.origin) and return
>
>       // get_op_user_agent_state() is an OP defined function
>       // that returns the User Agent's login status at the OP.
>       // How it is done is entirely up to the OP.
>       var opuas = get_op_user_agent_state();
>
>       // Here, the session_state is calculated in this particular way,
>       // but it is entirely up to the OP how to do it under the
>       // requirements defined in this specification.
>       var ss = CryptoJS.SHA256(client_id + ' ' + e.origin + ' ' +
>         opuas + ' ' + salt) + "." + salt;
>
>       var stat = '';
>       if (session_state === ss) {
>         stat = 'unchanged';
>       } else {
>         stat = 'changed';
>       }
>
>       e.source.postMessage(stat, e.origin);
>     };
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：例は、Client ID と Session State を最後の空白で分け、Session State の `.` の後をソルトとしています。
Client ID に空白が入っても分けられるので、この OP も最後の空白で分けます。
期待しないオリジンからのメッセージには、計算せずに `error` を返し、返事はどれも `e.source.postMessage(返事, e.origin)` で、送り主のオリジンにだけ送っています。
この OP も同じにします。
ブラウザ状態をどう読むかと、値をどう計算するかは、OP に任されていると書かれています。

**なぜこの条文を引くか**：iframe の URL をディスカバリで知らせることは、§3.3 が定めています。
載せる項目と、URL の決まりを確かめるために引きます。

> This OpenID Provider Metadata parameter MUST be included in the
> Server's discovery responses when Session Management and Discovery
> are supported:
>
> check_session_iframe
>
> REQUIRED. URL of an OP iframe that supports cross-origin
> communications for session state information with the RP Client,
> using the HTML5 postMessage API. This URL MUST use the "https"
> scheme and MAY contain port, path, and query parameter components.
> The page is loaded from an invisible iframe embedded in an RP page
> so that it can run in the OP's security context. It accepts
> postMessage requests from the relevant RP iframe and uses
> postMessage to post back the login status of the End-User at the
> OP.
>
> — OIDC Session Management 1.0 §3.3

**この条文から決まること**：ディスカバリに対応する OP は、`check_session_iframe` を載せなければならず（MUST）、URL は `https` でなければなりません（MUST）。
ページは RP のページに見えない iframe で埋め込まれ、OP のセキュリティの文脈で動くので、埋め込みを禁じるヘッダーを付けません。
URL は issuer の下の `/session/check` にするので、issuer が `https` なら、この URL も `https` になります。

引いた条文を合わせて読むと、オリジンを確かめること、`changed` と `unchanged` を返すこと、`check_session_iframe` を `https` の URL で載せることは MUST で、選ぶ余地がありません。
形の正しくないメッセージへの `error` は SHOULD ですが、返して失うものがないので、選ぶ余地はないと見立てました。
期待するオリジンを redirect_uri のオリジンにした点は、仕様が書いていないところを、`session_state` の計算に合わせて決めたものです。
ブラウザ状態の Cookie を読めないときの返事は、ケース [OP のブラウザ状態の置き場所](../browser-state-cookie/) で選びました。

## 確かめ方

次のテストで確かめています。

- `apps/hono/src/oidc-provider/features/session-management/check-session-iframe.test.ts` の `receive` のテスト：スクリプトの関数を、作り物の `window`、`document`、`XMLHttpRequest` の上で動かします。Cookie のブラウザ状態で計算した値に `unchanged` を、別のブラウザ状態や別のクライアントで計算した値に `changed` を、送り主のオリジンへ返すことを確かめます。空白を含む `client_id` を最後の空白までとして読むこと、形の正しくない 7 通りのメッセージにサーバーへ尋ねずに `error` を返すこと、サーバーが 403 を返したときに `error` を返すことも確かめます。尋ねる URL がページのパスの下の `/origin` であること、同じクライアントとオリジンには一度だけ尋ねること、403 の答えを覚えること、204 でも 403 でもない答えには `error` を返して次も尋ねること、`e.source` の無いメッセージに返さないこと、`postMessage` が投げても止まらないことも確かめます。
- 同じファイルの `sha256Hex` のテストは、スクリプトの SHA-256 が `crypto.subtle` と同じ値を返し、`computeSessionState()` と同じハッシュになることを確かめます。`CHECK_SESSION_SCRIPT` のテストは、`message` の受け口に `receive()` を付けることと、ES5 にない書き方を使わないことを確かめます。
- `endpoints/check-session/steps/check-message-origin.test.ts`：redirect_uri のオリジンを受け付け、ほかのオリジン、パスを含む値、既定のポートを書いた値、カスタムスキームの redirect_uri に対する `null`、登録されていないクライアント、`client_id` か `origin` の欠けた呼び出しを断ることを確かめます。
- `endpoints/check-session/page.test.ts`：`/session/check` が HTML を `Cache-Control: no-store` で返し、`X-Frame-Options` と CSP を付けないことと、`/session/check/origin` が 204 と 403 を返し分けることを確かめます。`request.test.ts` の `originCheckInputOf` のテストは、クエリから `client_id` と `origin` を読むことを確かめます。
- `feature.test.ts` の「should advertise the check_session_iframe on the issuer」と、ディスカバリの `pipeline.test.ts` の 2 つのテスト：ディスカバリの文書に、`check_session_iframe` として issuer の下の `/session/check` が載ることを確かめます。`feature.test.ts` の「should have the iframe answer unchanged for the session, then changed once the logout endpoint ended it」は、認可レスポンスの `session_state` に `unchanged` が、ログアウトの後に `changed` が返ることを確かめます。
- Next.js の `check-session-iframe.test.ts`、`check-message-origin.test.ts`、`feature.test.ts` と、`app/(session-management)/session/check/route.test.ts`、`app/(session-management)/session/check/origin/route.test.ts`：Hono と同じことを確かめます。
- E2E の `tests/e2e/specs/session-management.spec.ts`：ブラウザで、ログインの後に `unchanged` が、ログアウトの後に `changed` が返ることと、クライアントの redirect_uri のオリジンでないページから送ったメッセージに `error` が返ることを確かめます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-discovery-endpoint-verification`：ディスカバリの文書が 200 と JSON で返り、`check_session_iframe` と `end_session_endpoint` が `https` の URL であることを確かめます。
- `oidcc-session-management-rp-initiated-logout`：設定のときに、`check_session_iframe` が `https` の URL であることを確かめ、そうでなければ止まります。ログインの後とログアウトの後に、Suite のページに OP の iframe と Suite の iframe を埋め込みます。Suite の iframe は、`client_id` と `session_state` を空白でつないで OP の iframe に送り、返事が issuer のオリジンから届いたときだけ、その値を結果として Suite に渡します。ログインの後は `unchanged` を、ログアウトの後は `changed` を求めます。

実装の後に、Hono の Cloudflare のサンプルで、OP が答える 6 つの `response_type` のそれぞれについて、2 つのモジュールを手元で走らせ、どれも通りました。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
