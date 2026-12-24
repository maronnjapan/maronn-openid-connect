## isClientRegistrationError

`ClientRegistrationError` の形なら true を返す。

`name` が `'ClientRegistrationError'` で、`error` と `errorDescription` が文字列のオブジェクトを、このエラーとみなす。

`instanceof` は、生成されたコードがこのパッケージを 2 度読み込む構成では偽になる。
Next.js の本番ビルドは `instrumentation.ts` とルートハンドラを別のバンドルにするので、`instrumentation.ts` の側で組み立てた登録ポリシーが投げたエラーのクラスは、ルートハンドラが読み込んだクラスとは別のオブジェクトになる。
そのため、レスポンスの振り分けはクラスの同一性に頼らず、この関数で行う。
