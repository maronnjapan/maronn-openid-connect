## readGoogleLoginParam

ボディから `name` の値を取り出し、文字列なら返す。

`source` が `URLSearchParams` か `FormData` なら `get()` で読み、それ以外のオブジェクトならプロパティを読む。
値がないときと、文字列でないとき（`FormData` の `File` や、フレームワークがボディを解析して作った配列など）は `undefined` を返す。

## parseGoogleRedirectCredential

ボディから ID トークンと `g_csrf_token` を取り出す。

`login_uri` に届いた POST のボディから `credential`（ID トークン）、`g_csrf_token`、`select_by` を読み、空でない値だけを結果に入れて返す。
`g_csrf_token` がなくてもここでは投げず、{@link validateGoogleCsrfToken} が拒否する。

@throws {GoogleLoginError} `missing_credential`: `credential` がないか空文字のとき

## parseGoogleCsrfTokenCookie

`Cookie` ヘッダーの `g_csrf_token` の値を返す。

名前と値の前後の空白は取り除いて扱い、最初に見つかった `g_csrf_token` の値を返す。
ヘッダーがないとき、`g_csrf_token` がないとき、その値が空のときは `undefined` を返す。

## constantTimeEqual

文字列を定数時間で比べ、等しければ `true` を返す。

`crypto.timingSafeEqual` は同じ長さのバッファしか比べられないので、それぞれの SHA-256 のダイジェスト（どちらも 32 バイト）どうしを比べる。
そのため、文字列の長さの違いも比較にかかる時間に表れない。

## validateGoogleCsrfToken

Cookie とボディの `g_csrf_token` の一致を検証する。

ダブルサブミット Cookie による CSRF 対策である。
GIS は同じ値を `g_csrf_token` の Cookie と POST のボディの両方に入れる。
攻撃者がほかのサイトから送らせた POST では、Cookie の値を知らないのでボディの値を合わせられない。
そのため、両者が一致しない POST を拒否する。

Google のドキュメントのサンプルと同じ順に、次の三つを確かめる。
1. Cookie に `g_csrf_token` がある。
2. ボディに `g_csrf_token` がある。
3. 両者が一致する（定数時間で比べる）。

@throws {GoogleLoginError} `csrf_token_missing_in_cookie`: Cookie に値がないとき
@throws {GoogleLoginError} `csrf_token_missing_in_body`: ボディに値がないとき
@throws {GoogleLoginError} `csrf_token_mismatch`: 両者が一致しないとき
