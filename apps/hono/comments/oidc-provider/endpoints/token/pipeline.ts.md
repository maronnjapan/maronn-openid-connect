## handleTokenRequest

トークンリクエストを処理し、結果を HTTP レスポンスにして返す。

## token

トークンエンドポイントのステップを順に呼び、トークンレスポンスかエラーレスポンスの記述を返す。

`responseHeaders` は、どの応答にも付けるヘッダーをステップが書く入れ物である（機能のブロックが `DPoP-Nonce` を書く）。

[^1]: 発行するトークンを束縛する値（token-binding.ts）は、束縛の方法を持つ機能のブロックのうち、先に決めたものの値である。どのブロックも決めなければ undefined で、Bearer トークンを発行する。
[^2]: One timestamp for the whole response so the issued tokens and the stored token metadata agree on iat / exp.
