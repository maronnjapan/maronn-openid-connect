## dpopNonceKeyOf

DPoP の nonce の MAC に使う鍵を返す。

`secret` があれば、その UTF-8 のバイト列を HMAC-SHA256 の鍵にする。
同じ秘密を持つインスタンスは、互いが発行した nonce を受け付ける。
`secret` が無ければ、このインスタンス（Workers では isolate、Node.js ではプロセス）で初めて呼ばれたときに 32 バイトの乱数から鍵を作り、以後はその鍵を返す。
その鍵は `shared()` で `globalThis` に置くので、フレームワークがこのモジュールを二度以上読み込んでも、同じインスタンスの中では同じ鍵である。
その鍵はどこにも保存しないので、ほかのインスタンスや、再起動した後のインスタンスは、その鍵の nonce を受け付けない（`OidcProviderOptions.dpopNonceSecret` の JSDoc を参照）。

@spec RFC 9449 §8
@spec RFC 2104 §3
@throws {Error} `secret` が 32 バイトより短いとき（設定の誤り）

## issueDpopNonce

`scope` のサーバーが `now` に発行する、新しい DPoP の nonce を返す。

`payload` に `now` と 12 バイトの乱数を入れ、`key` で MAC を付ける。

@spec RFC 9449 §8
@spec RFC 9449 §8.1
@spec RFC 9449 §9

## verifyDpopNonce

`nonce` が、`scope` のサーバーが `key` で最近発行した DPoP の nonce かを返す。

次をすべて満たすときだけ `true` を返す。
- `<payload>.<mac>` の形で、どちらも正規の base64url である
- `mac` が、`scope` の役割と issuer と `payload` の `key` での HMAC-SHA256 である（比較は Web Crypto の `verify` に任せ、一致するまでの時間で値を漏らさない）。`key` を持つサーバーだけが MAC を作れるので、MAC の合う `payload` は、このモジュールが作った 20 バイトの `payload` だけである
- 発行した時刻が `now` より 5 秒を超えて未来でなく、`now` から `lifetimeSeconds` 秒より前でもない

サーバーは最近発行した nonce の範囲を覚えておけばよい（RFC 9449 §8）ので、範囲の中の nonce は何度でも受け付ける。
同じ DPoP proof の再利用は、`jti` の検査が拒否する（RFC 9449 §11.1）。

@spec RFC 9449 §8
@spec RFC 9449 §8.2
@spec RFC 9449 §9
@throws {Error} `lifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）

## importDpopNonceKey

バイト列を、DPoP の nonce の MAC に使う HMAC-SHA256 の鍵にして返す。

鍵は取り出せない（`extractable` が `false`）。

## macInputOf

nonce の MAC の対象のバイト列を返す。

`DPoP-Nonce`、サーバーの役割、issuer を NUL で区切った UTF-8 のバイト列に、`payload` をつないだものである。
NUL は issuer の URL に入らないので、区切りがずれて別の役割や issuer の対象と同じになることはない。
