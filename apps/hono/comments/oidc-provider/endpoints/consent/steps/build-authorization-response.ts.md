## buildConsentRedirect

認可レスポンスを、求められたレスポンスモードで作る。

`/authorize` のステップが機能のレスポンスモードをトランザクションに記録していれば、その機能がレスポンスモードを復元して認可レスポンスを作る（endpoints/authorize/response-mode.ts の `restoreResponseMode()`）。
例えば JARM では、パラメータを署名して 1 つの `response` クエリパラメータにまとめ、その `iss` クレームが RFC 9207 の発行者を示す（JARM §2.3.1）。
`form_post` のレスポンスモード（OAuth 2.0 Form Post Response Mode）では、パラメータを HTML のフォームから送る。
記録がなければ、パラメータをリダイレクト URI のクエリに入れ、`iss` を加える（RFC 9207 §2）。
`iss` があると、クライアントはレスポンスを返した発行者が想定どおりかを確かめられる。

返す結果には、トランザクションの Cookie を消す `Set-Cookie` の値を付け、その後に `cookies` の値を付ける。
承認の成功の応答では、`buildApprovedConsentRedirect()` が、機能が足すパラメーター（Session Management の `session_state` など）を `parameters` に入れ、Cookie を `cookies` で渡す。
拒否の応答（`deny-authorization.ts`）は、どちらも渡さずにこの関数を呼ぶ。

@throws {Error} トランザクションに記録されたレスポンスモードを、有効などの機能も扱わないとき（トランザクションの途中で設定が変わったときなど）。
@spec RFC 9207 §2
@spec OpenID Connect Session Management 1.0 §2

## buildApprovedConsentRedirect

同意の後の成功の認可レスポンスを、機能が足すパラメーターと Cookie を加えて作る。

有効な機能の `session.authorizationResponse` を、ブラウザのセッション ID、クライアント、redirect_uri で呼び（`sessionResponseExtrasOf()`）、返ったパラメーターを `parameters` の前に置いて `buildConsentRedirect()` に渡す。
同じ名前のパラメーターがあれば、`parameters`（認可コードと `state`）の値が勝つ。
返ったパラメーターは、レスポンスモードで符号化する前に加えるので、JARM では JWT の中に入る。
返った Cookie は、トランザクションの Cookie を消す `Set-Cookie` の後に付ける。
セッション ID がないセッションでは、機能を呼ばず、`buildConsentRedirect()` と同じ応答を返す。

@throws {Error} `buildConsentRedirect()` が投げるとき、または機能のフックが投げたとき。
@spec RFC 9207 §2
@spec OpenID Connect Session Management 1.0 §2
