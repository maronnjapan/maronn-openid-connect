## originCheckInputOf

GET `/session/check/origin` のリクエストから、確かめる `client_id` とオリジンを取り出して返す。

取り出すのは、URL のクエリの `client_id` と `origin` である。
同じ名前のパラメータが複数あれば最初の値を使い、無ければ `null` にする。
