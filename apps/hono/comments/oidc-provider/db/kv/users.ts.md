## registerUser

ユーザーを KV ストアに保存する。

`sub` のレコード（`keys.user()`）を書き、同じ `sub` で登録済みのレコードを置き換える。
`email` と `email_verified` はそれぞれの項目に、ほかのクレームは `claims` に入れる。
`password` を渡せばハッシュ（`hashPassword()`）にして保存し、渡さなければパスワードのないユーザーになる。
パスワードのないユーザーは、OP のログインフォームを使えない。

登録済みのレコードの作成日時（`created_at`）と、紐付いた外部アカウント（`federated_identities`）は引き継ぐ。

## hashPassword

パスワードのハッシュを新しいソルトで作って返す。

ソルトは呼ぶたびに乱数で作る。
返す値は `pbkdf2-sha256$<反復回数>$<ソルト>$<ハッシュ>` の形式で、ユーザーのレコードの `password_hash` に保存する。
ソルトとハッシュは base64url でエンコードする。

## verifyPassword

パスワードがハッシュと一致すれば `true` を返す。

ハッシュはユーザーのレコードの `password_hash` の値である。
ハッシュがないとき（`null`、またはほかの形式の値）も、ハッシュを計算してから `false` を返す。
かかった時間から、ユーザーがいるかどうかや、パスワードを持っているかどうかがわからないようにするためである。
計算したハッシュは定数時間で比較する（`constantTimeEqual()`）。

@throws {DOMException} `InvalidCharacterError`: 値の形式は合っているが、ソルトかハッシュが base64url として正しくないとき（`parsePasswordHash()`）

## derivePasswordHash

パスワードから 32 バイトのハッシュを計算して返す。

Web Crypto API の PBKDF2-HMAC-SHA256 で、引数のソルトと反復回数を使って計算する。

## parsePasswordHash

保存されたパスワードのハッシュを解析して返す。

`pbkdf2-sha256$<反復回数>$<ソルト>$<ハッシュ>` の形式の値から、反復回数と、ソルトとハッシュのバイト列を取り出す。
ほかの形式の値には `undefined` を返す。
ほかの形式とは、アルゴリズムが違う値、部分が足りない値、空の部分や余分な部分がある値、反復回数が正の整数でない値である。

@throws {DOMException} `InvalidCharacterError`: ソルトかハッシュが base64url として正しくないとき

## constantTimeEqual

二つのバイト列が等しければ `true` を返す。

比較にかかる時間は、値の違う位置によらない。
長さが違えば、すぐに `false` を返す。

## toBase64Url

バイト列を base64url でエンコードして返す。

パディングは付けない。

## fromBase64Url

base64url の文字列をデコードして、バイト列を返す。

パディングはあってもなくてもよい。

@throws {DOMException} `InvalidCharacterError`: 値が base64url として正しくないとき
