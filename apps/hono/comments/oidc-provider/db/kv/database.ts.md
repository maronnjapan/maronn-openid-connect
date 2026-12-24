## KvDatabase.get

The value of key, or null when the key is missing or has expired.

## KvDatabase.set

Store value under key, replacing the value that is there.

## KvDatabase.setIfAbsent

Store value under key only when the key is missing, atomically; true when it stored the value.

## KvDatabase.delete

Remove key. A missing key is not an error.

## readRecord

`key` の値を JSON として解析し、レコードとして返す。

キーがないとき（期限切れのときを含む）は `undefined` を返す。

@throws {SyntaxError} 値が JSON として正しくないとき（`JSON.parse()`）

## writeRecord

`record` を JSON にして `key` に保存する。

キーにある値は置き換える。
`ttlSeconds` を渡すと、その秒数が過ぎたキーはないものとして読まれる。
渡さなければ、キーは期限切れにならない。
