## createDatabase

このプロセスの KV ストアを返す。

最初の呼び出しで `openDatabase()` を呼んでストアを開いて `globalThis` に置き、以後はどの呼び出しにも同じストアを返す。
Next.js はこのモジュールを層ごと（ルートハンドラ、サーバーアクション、`instrumentation.ts`）に読み込むが、どの層も同じストアを使う。
開くのは、Upstash Redis の URL とトークンが設定されていれば Upstash Redis、なければ `node:sqlite` のストアである。

@throws {Error} 最初の呼び出しで、Vercel の上なのに Upstash Redis の URL とトークンがないとき（`openDatabase()`）

## openDatabase

環境変数で選んだ KV ストアを開いて返す。

`UPSTASH_REDIS_REST_URL` と `UPSTASH_REDIS_REST_TOKEN` がどちらも設定されていれば、Upstash Redis のストアを返す（`openUpstash()`）。
そうでなければ、`OIDC_SQLITE_PATH` のファイル（既定は `.data/oidc.sqlite`）を `node:sqlite` で開いたストアを返す（`openSqlite()`）。

@throws {Error} Vercel の上（`VERCEL` が設定されている）で Upstash Redis の URL とトークンがないとき（ほかのサーバーレス関数からは読めないファイルに書かないため）

## openUpstash

Upstash Redis の REST API を使う KV ストアを返す。

返すストアの各メソッドは、Redis のコマンドを一つ送る（`GET`、`SET`、`SET ... NX`、`DEL`）。
有効期間を渡されたときは、`EX` で秒数を付ける。

@throws {Error} 返したストアのメソッドで、HTTP のエラーか Upstash のエラーが返ったとき

## openSqlite

`node:sqlite` のテーブルを使う KV ストアを返す。

`path` のファイルを開き（`:memory:` ならメモリ上に作り）、`kv` テーブルがなければ作る。
ファイルのディレクトリがなければ、それも作る。
各メソッドは SQL 文を一つ実行し、SQLite は一つの文をまとめて実行するので、複数のプロセスがファイルを共有していても `setIfAbsent` はアトミックである。

[^1]: 同じファイルを同時に開いたプロセス（`next build` のワーカーと、動いている `next start` など）が、`database is locked` で失敗せずにロックを待つようにする。
[^2]: `expires_at` はエポックミリ秒で、`NULL` なら期限切れにならない。
[^3]: 期限切れのキーはないものとみなすので、挿入で置き換えてよい。
