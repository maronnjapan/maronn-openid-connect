---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

experimental と google-login は、`@maronn-openid-connect/core` に依存しなくなった。
peerDependencies から core を外したので、core のバージョンを気にせずに入れられる。
公開している関数の名前、引数、戻り値は変わらない。

- experimental は、使う core の関数と型の写しを、パッケージの中（`src/internal/`）に持つ。写しは `exports` に載せないので、import できない。
- ID-JAG の発行（`resolveIdJagSubjectFromRefreshToken()`）は、写した `TokenError` と、`name` が `'TokenError'` の例外を、`invalid_request` に替える。渡したリゾルバが core の `TokenError` を投げたときも、これまでどおり `invalid_request` で拒否する。
- google-login は、nonce を、core と同じく Web Crypto の `crypto.getRandomValues()` で作る。nonce の長さと文字の種類は変わらない。
