## validateDpopJktParameter

認可リクエストの `dpop_jkt` を確かめ、認可コードを束縛する鍵の確認（`cnf`）を返す。

`dpop_jkt` がない（または値が空の）ときは `undefined` を返し、認可コードは鍵に束縛しない。
`dpop_jkt` は DPoP の鍵の JWK Thumbprint（SHA-256 を base64url にした 43 文字）で、返した確認 `{ jkt }` はトランザクションから認可コードへ引き継がれる。
トークンエンドポイントは、その認可コードを、同じ鍵の DPoP proof を送った交換でだけ受け付ける（RFC 9449 §10）。
`params` は、PAR でプッシュしたリクエストなら、プッシュしたパラメータを展開した後のものなので、PAR のボディの `dpop_jkt` もここで読む。
検証した Request Object に `dpop_jkt` のクレームがあれば、クエリの値より優先する（OIDC Core 1.0 §6.1）。
core が Request Object のクレームで上書きするパラメータ（`effectiveParams`）は決まった名前だけなので、`dpop_jkt` は Request Object のクレーム（`requestObjectClaims`）から読む。

@spec RFC 9449 §10
@spec OIDC Core 1.0 §6.1
@throws {AuthorizationError} `invalid_request`: `dpop_jkt` が JWK Thumbprint の形でないとき（クライアントへリダイレクトで返す）
