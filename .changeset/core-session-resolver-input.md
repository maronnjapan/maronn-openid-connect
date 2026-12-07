---
'@maronn-openid-connect/core': minor
---

`SessionResolver` と `resolvePromptNoneSession()` に、セッションを探すために渡す値の型の型引数 `TInput` を足す。既定は今までどおり受信した `Request` なので、既存のリゾルバと呼び出しはそのまま型に合う。

- `SessionResolver<TInput = Request>` の `resolve(input: TInput)` は、`input` からセッションを探す。受信した `Request` を OP の処理に渡したくないアプリは、リクエストから取り出した値（`Cookie` ヘッダーの値を持つオブジェクトなど）の型を `TInput` に指定する。
- `resolvePromptNoneSession<TInput>(transaction, sessionResolver, input)` は、受け取った `input` をそのまま `sessionResolver.resolve()` に渡す。第 3 引数の名前が `request` から `input` に変わるだけで、振る舞いは変わらない。
