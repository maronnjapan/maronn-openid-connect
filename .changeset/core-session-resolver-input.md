---
'@maronn-openid-connect/core': minor
---

`SessionResolver` と `resolvePromptNoneSession()` が、セッションを探すのに使う値の型を型引数で受け取れるようにする。

- `SessionResolver<TInput = Request>`: `resolve(input: TInput)` が受け取る値の型を指定できる。指定しなければ、これまでと同じ Web 標準の `Request` である。
- `resolvePromptNoneSession<TInput = Request>(transaction, sessionResolver, input)`: 第 3 引数は、リゾルバの型引数と同じ型の値である。

リクエストから取り出した値だけの型（たとえば `{ cookie: string | null }`）を指定すれば、Hono の `Request` を持たない場所（Next.js のページや Server Action、テスト）からも同じリゾルバを呼べる。
型引数を指定しないコードは、変更なしでそのまま動く。
