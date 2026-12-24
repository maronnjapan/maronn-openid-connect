## ProviderRequest.readBody

Reads the body as UTF-8 text: an empty string when there is none. It is a
function so that the provider reads no body of a GET or of a method it
refuses, and can check the headers first (the registration endpoint).
(Fastify reads the body itself, up to its bodyLimit, before it calls the
provider.) A handler calls it at most once.

## formOf

フォームの送信のフィールドを読んで返す。

読むのは、`Content-Type` が `application/x-www-form-urlencoded` のボディだけである。
ほかの形式のボディ（`multipart/form-data` など）のときと、ボディを読めないときは、フィールドを空にする。

## formFieldOf

フォームのフィールドの値を返す。

同じ名前のフィールドが複数あれば最後の値を返し、フィールドがなければ空文字列を返す。
