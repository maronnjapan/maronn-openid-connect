## isDpopError

値が DPoP の検査の失敗（`DpopError`）かを、形で見分けて返す。

形で見分けるのは、別に読み込まれた（バンドルで複製された）このモジュールのエラーも同じに扱うためである。
`name` が `DpopError` で、`error` が DPoP の検査のエラーコード（`DpopErrorCode`）のどれかで、文字列の `errorDescription` を持つ値を、DPoP の検査の失敗とみなす。
ほかのエラーコードを持つ値は、`error` の型が `DpopErrorCode` に合わないので、DPoP の検査の失敗とみなさない。
