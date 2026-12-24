## isMtlsError

値が mTLS の検査の失敗（`MtlsError`）かを、形で見分けて返す。

形で見分けるのは、別に読み込まれた（バンドルで複製された）このモジュールのエラーも同じに扱うためである。
`name` が `MtlsError` で、`error` が mTLS の検査のエラーコード（`MtlsErrorCode`）のどれかで、文字列の `errorDescription` を持つ値を、mTLS の検査の失敗とみなす。
