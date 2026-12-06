---
'@maronn-openid-connect/cli': patch
---

生成で機能のブロックを取り除いたあと、ブロックを持つ関数の引数を本文がもう読まなければ、その引数の名前の前に `_` を付ける。`noUnusedParameters` を有効にしたプロジェクトで、生成したコードの型検査を通すためである。たとえば DPoP の機能を有効にしない生成では、トークンエンドポイントの `token()` の `responseHeaders` が `_responseHeaders` になる。一行で書いた `function` の宣言だけを読み、ルートに渡すアロー関数の引数は変えない。
