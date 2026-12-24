## jarmResponseMode

`query.jwt` のレスポンスモードを作って返す。

作ったレスポンスモードの `respond()` は、認可レスポンスのパラメータをクレームにした JWT を `signingKey` で署名し、その JWT をクエリの `response` に付けたリダイレクト URI へのリダイレクトを返す（JARM §2.3.1）。
発行者は JWT の `iss` クレームで示すので、`iss` パラメータは付けない。
JWT の `aud` はクライアントで、有効期間は `jarmConfig.jarmResponseLifetimeSeconds` 秒である。
署名方式と鍵の選択に同じ設定を使う。

@spec JARM §2.3.1

## selectJarmSigningKey

公開した署名方式で JARM に署名できる鍵を選び、なければ例外を投げる。
