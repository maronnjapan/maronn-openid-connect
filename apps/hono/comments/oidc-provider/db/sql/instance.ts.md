## createDatabase

OP がデータを保存する SQL のデータベースを返す。

この関数は利用者が書く。
生成されたままでは、`SqlDatabase` を返さずに常に `Error` を投げる。
実装の例はこのファイルの末尾にある。

生成されたアプリは、リクエストごとに、そのリクエスト（`ProviderRequest`）を渡して呼ぶ。
Cloudflare Workers では、D1 などのバインディングを `env`（`env.DB`）から読める。

@throws {Error} 利用者が書き換える前は常に投げる
