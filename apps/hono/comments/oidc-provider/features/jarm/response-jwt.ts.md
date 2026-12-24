## assertJarmLifetimeSeconds

有効期間が 5〜600 秒の整数でなければ例外を投げる。

検証するのは、レスポンスの JWT の有効期間の設定（`jarmConfig.jarmResponseLifetimeSeconds`）である。
生成されたコードは `jarmConfig` の宣言の直後にこの関数を呼び、範囲外の設定では OP が起動しないようにする。
上限の 600 秒は、JARM §2.1 が推奨する有効期間の最大値（10 分）である。

@throws {Error} 5〜600 秒の整数でないとき
@spec JARM §2.1

## createJarmResponseJwt

JARM の認可応答を指定の方式で署名し、鍵が一致しなければ拒否する。

[^1]: 必須の `iss`、`aud`、`exp` を入れる（JARM §2.1）。パラメータを入れた後に代入するので、同じ名前のパラメータがあっても、これらの値で上書きされる。

## buildJarmRedirectUrl

リダイレクト URI のクエリに JWT を付けて返す。

`responseJwt` を `response` パラメータの値としてクエリに付け、URL の文字列を返す。
`redirectUri` のクエリに `response` がすでにあれば、その値を置き換える。

付けるのは `response` パラメータだけで、`code`、`state`、`iss` をそのままクエリに付けることはしない。
発行者は、JWT の `iss` クレームで示すためである。

@throws {TypeError} `redirectUri` を `URL` として解析できないとき
@spec JARM §2.3.1
