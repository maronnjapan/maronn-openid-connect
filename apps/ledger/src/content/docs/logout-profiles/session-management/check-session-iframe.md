---
title: "check_session_iframe の応答"
description: RP のページに埋め込まれた OP の iframe が、postMessage で届いた client_id と session_state に、どのオリジンへ何を返すかと、ディスカバリに載せる check_session_iframe の URL を決めるケース。
status: proposed
assessment: spec-defined
specs:
  - OIDC Session Management 1.0 §3.2
  - OIDC Session Management 1.0 §3.3
focus: [check, discovery]
conformance:
  - oidcc-session-management-discovery-endpoint-verification
  - oidcc-session-management-rp-initiated-logout
---

## このページを読む目的

OP の iframe（check_session_iframe）が、RP の iframe から届いたメッセージに何を返すかと、その URL をディスカバリでどう知らせるかを、条文から辿るためのページです。
このケースは、[check_session_iframe と session_state を出す](../) の 4 つのケースの最後です。
読んだ後は、ここまでの機能を認定の計画で確かめる次の実装方針、[ログアウトの認定計画を手元と CI で走らせる](../../conformance/) へ進んでください。

## 判断してほしいこと

このケースは、仕様どおりと見立てました。
ただし、`session-management` の機能のコードは、問い 9 の答えを待ってから実装します。
iframe がブラウザ状態の Cookie を読めないときに何を返すかは、このケースではなく、問い 9 のケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で決まります。
推す案 A では `error` を、案 B では `changed` を返します。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- メッセージの送り主のオリジンが、そのクライアントの登録した redirect_uri のどれかのオリジンと一致しなければ、計算せずに `error` を返すこと。仕様は、期待するオリジンが何かを書いていません。redirect_uri のオリジンにしたのは、OP が `session_state` をそのオリジンで計算するからです。選ぶ余地があると考えるなら返してください。
- メッセージの形が正しくないとき（空白が無い、`client_id` が空、`session_state` にソルトが無い）に `error` を返すこと。
- 計算し直した値と送られた値が違えば `changed` を、同じなら `unchanged` を返すこと。
- 返事を、`e.source.postMessage(返事, e.origin)` で、送り主のオリジンにだけ送ること。
- ディスカバリに、`check_session_iframe` として、issuer の下の URL（`${issuer}/session/check`）を載せること。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「RP が check_session_iframe でセッションが変わったかを確かめる」です。
RP は、自分のページに OP の iframe と RP の iframe を埋め込み、RP の iframe から OP の iframe へ、`client_id` と `session_state` を空白でつないだ文字列を `postMessage` で送ります。
親の実装方針の「check_session_iframe のページと、オリジンを確かめるルート」で示した、iframe のスクリプトの `message` の受け口と `isExpectedOrigin()` から出てきた検討です。
受け口は、メッセージを `client_id` と `session_state` に分け、送り主のオリジンを OP のサーバーに確かめ、ブラウザ状態の Cookie を読んで計算し直し、返事を送ります。

2 つ目は「ディスカバリ」です。
機能の `discovery` が、iframe の URL を `check_session_iframe` として載せます。

関わるケースは 2 つです。
iframe が計算し直す値の形と入力は、ケース [成功の応答に session_state を付ける](./session-state-in-response/) がサーバーの側で決めていて、iframe は同じ式で計算します。
Cookie を読めないときの返事は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) が決めます。

## したこと

まだ実装していません。
`session-management` の機能を有効にした OP は、次のようにする計画です。

- `GET /session/check` で、iframe のページを返します。ページは、`message` の受け口を持つスクリプトだけを持ちます。OP は、いま `X-Frame-Options` も CSP の `frame-ancestors` も付けていないので（`apps/hono/src` と `apps/nextjs/src` を検索して確かめました）、RP のページに埋め込めます。
- 受け口は、届いた文字列を最後の空白で `client_id` と `session_state` に分け、`session_state` の `.` の後をソルトとします。文字列でない、空白が無い、`client_id` が空、ソルトが無いときは、`error` を返します。
- 次に、`GET /session/check/origin?client_id=…&origin=…` で、送り主のオリジン（`e.origin`）が、そのクライアントの redirect_uri のどれかのオリジンと一致するかを、OP のサーバーに確かめます。サーバーは、一致すれば 204 を、登録されていないクライアントか一致しないオリジンには 403 を返します。403 なら、`error` を返します。同じクライアントとオリジンの答えは、iframe の中で覚えておきます。
- ブラウザ状態の Cookie を読み、`client_id`、送り主のオリジン、ブラウザ状態、ソルトから、サーバーと同じ式で値を計算し直します。送られた値と同じなら `unchanged` を、違えば `changed` を返します。Cookie を読めないときの返事は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の答えに従います。
- 返事は、`e.source.postMessage(返事, e.origin)` で送ります。
- ディスカバリの文書に、`check_session_iframe` として `${issuer}/session/check` を載せます。iframe は issuer と同じオリジンから返るので、RP の iframe は、issuer のオリジンから届いた返事だけを受け取れば済みます。

## 根拠

実装するのは、iframe のスクリプトの `message` の受け口と、ディスカバリの項目です。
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
`session_state` は redirect_uri のオリジンで計算するので（ケース [成功の応答に session_state を付ける](./session-state-in-response/)）、ほかのオリジンから届いた値は、計算し直しても合わないからです。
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
ブラウザ状態の Cookie を読めないときの返事は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で選びます。

## 確かめ方

テストは、実装するときに書く予定です。

- `features/session-management/origin.test.ts`（新しいファイル）：`isExpectedOrigin()` が、redirect_uri のオリジンと一致すれば `true` を、一致しないオリジン、登録されていないクライアント、`client_id` か `origin` の欠けた呼び出しには `false` を返すことを確かめます。
- `features/session-management/endpoints/check-session/page.test.ts`（新しいファイル）：`/session/check` が HTML を返し、`X-Frame-Options` を付けないことと、`/session/check/origin` が 204 と 403 を返し分けることを確かめます。
- `features/session-management/feature.test.ts`（新しいファイル）：`discoveryOf([sessionManagement], …)` が、`check_session_iframe` として issuer の下の `/session/check` を返すことを確かめます。
- iframe のスクリプトが、形の正しくないメッセージと断ったオリジンに `error` を、計算し直した値が合えば `unchanged` を、合わなければ `changed` を返すことも確かめます。スクリプトをどの仕組みで動かして確かめるかは、まだ決めていません。
- Next.js の同じルートにも、同じテストを置きます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-discovery-endpoint-verification`：ディスカバリの文書が 200 と JSON で返り、`check_session_iframe` と `end_session_endpoint` が `https` の URL であることを確かめます。
- `oidcc-session-management-rp-initiated-logout`：設定のときに、`check_session_iframe` が `https` の URL であることを確かめ、そうでなければ止まります。ログインの後とログアウトの後に、Suite のページに OP の iframe と Suite の iframe を埋め込みます。Suite の iframe は、`client_id` と `session_state` を空白でつないで OP の iframe に送り、返事が issuer のオリジンから届いたときだけ、その値を結果として Suite に渡します。ログインの後は `unchanged` を、ログアウトの後は `changed` を求めます。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、記録を足した。
