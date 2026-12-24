## scriptRedirectTargetOf

ログアウトの画面がスクリプトとリンクで移ってよい戻り先なら `location` を、移ってはならないなら `undefined` を返す。

`location` を `URL` で読み、スキームが `javascript:`、`data:`、`file:`、`vbscript:`、`blob:` のどれかか、`URL` で読めないときに `undefined` を返す。
スキームの組は、core の `validateRegisteredRedirectUris()` が `redirect_uri` に禁じる危険なスキームと同じである（OAuth 2.0 Security BCP、RFC 8252 §8.5）。
`javascript:` の戻り先を `location.replace()` やリンクに置くと、そのスクリプトが OP のオリジンで動くからである。
302 の `Location` ヘッダーなら、ブラウザは `javascript:` の URL へ移らないので、この確かめは要らない。
`POST /register` は危険なスキームの `post_logout_redirect_uris` を断るが、設定やデータベースで登録したクライアントの値は確かめられていないので、画面に渡す前にここで確かめる。
スキームは先頭の文字列ではなく `URL` の `protocol` で比べるので、前後の空白やスキームの中のタブで比較をすり抜けない。
`com.example.app:/logout` のようなネイティブアプリの独自スキームは、危険なスキームではないので `location` を返す。

@spec RP-Initiated Logout 1.0 §3
@spec OAuth 2.0 Security BCP
@spec RFC 8252 §8.5

## postLogoutRedirectScript

ウィンドウの `load` か 5 秒後の早いほうで、一度だけ `redirectTo` へ移るスクリプトの `<script>` 要素を、HTML の文字列で返す。

ウィンドウの `load` は、ページの中の iframe を読み終えてから起きるので、RP のログアウトの URI を開いてから戻せる（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。
5 秒で待つのをやめるのは、応答しない RP がいても、エンドユーザーをこの画面に留めないためである。
移るのは `location.replace()` で、ブラウザの履歴にこの画面を残さない。
meta refresh と `Refresh` ヘッダーは使わない。OIDF Conformance Suite のブラウザ（HtmlUnit）が、その URL を小文字にして `state` を変えてしまうからである。

`redirectTo` は `JSON.stringify()` で JavaScript の文字列にし、`<`、`>`、`&`、U+2028、U+2029 を `\u` のエスケープに置き換えてから埋め込む。
そのため、URI の文字で `<script>` 要素が閉じたり、スクリプトが壊れたりしない。
スクリプトは、古いブラウザ（HtmlUnit を含む）でも動くように ES5 の構文だけで書く。

@spec RP-Initiated Logout 1.0 §3
@spec OIDC Front-Channel Logout 1.0 §3
