## renderConsentPage

同意画面を描画し、HTML で応答する。

同意画面の見た目を変えるときは、この関数だけを変えればよい（ビューを差し替える、別の手段で描画した HTML を返す、独自の UI へリダイレクトする）。

`renderView()` は、ヘッダーで別の指定をしない限り `Cache-Control: no-store` を付ける。
Cached forms could disclose the transaction’s csrf_token or client to another browser or later flow.
独自の応答を返すときも、このヘッダーを付ける。

## showConsent

ブラウザの Cookie と URL が指すトランザクションの同意画面を返す（`GET /consent`）。

## decideConsent

送られた同意の決定を記録し、ブラウザの次の行き先で応答する（`POST /consent`）。

[^1]: OIDC Core 1.0 Section 3.1.2.4 / 3.1.2.6: no decision was obtained, which is not the same as the End-User denying — so the browser stays on the OP's own error page instead of being sent back to the client. 'approve' and 'deny' are the values the logic accepts; the buttons in views.tsx consentPage() must keep sending exactly those.
[^2]: Approved or denied: the authorization response, in the response mode the request asked for (a redirect, or the form a form_post response is posted from).
