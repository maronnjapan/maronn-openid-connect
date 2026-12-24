## redeemCibaRequest

グラントタイプが CIBA ならトークンで応答する。

`grant_type` が CIBA の URN でなければ、何もせず `undefined` を返す。
トークンエンドポイントのパイプラインは、このステップをクライアント認証の直後、`grant_type` の検証より前に実行する。
`grant_type` の検証（core の `validateGrantTypeSupported()`）は `authorization_code` と `refresh_token` しか受け付けず、この URN を `unsupported_grant_type` で拒否するためである。
CIBA のグラントなら、このステップが応答まで行い、標準のグラントの処理には進まない。

`auth_req_id` のリクエストが承認済みなら、アクセストークンと ID トークン（`scope` に `offline_access` があればリフレッシュトークンも）を発行してストアに保存し、200 のトークンレスポンスで応答する。
承認済みでなければ、`processCibaGrant()` が投げる `CibaGrantError` を、同じコードとステータス（400）の `TokenEndpointError` にして投げる。
クライアントの `id_token_signed_response_alg` に合う ID トークンの署名鍵がなければ、500 の `server_error` を表す `TokenEndpointError` を投げる。
投げた `TokenEndpointError` は、トークンエンドポイントのエラー応答のステップがそのまま返す。
機能（dpop）がトークンを鍵に束縛するとき（`binding`）は、アクセストークンをその鍵に束縛し、束縛が `refreshTokenCnf` を持つとき（パブリッククライアントのとき）はリフレッシュトークンも束縛する（RFC 9449 §5）。

本番のコードで使うときは、バージョンを固定する。

@spec CIBA Core 1.0 §10.1
@spec CIBA Core 1.0 §11
@spec RFC 9449 §5
@throws {TokenEndpointError} `authorization_pending`、`slow_down`、`access_denied`、`expired_token`、`invalid_request`、`invalid_grant`、`unauthorized_client`: `auth_req_id` のリクエストが承認済みでないか、使えないとき（ステータスは 400）。
@throws {TokenEndpointError} `server_error`: クライアントの `alg` に合う ID トークンの署名鍵がないとき（ステータスは 500）。

[^1]: `auth_req_id` のリクエストの状態を判定し、承認済みならトークンの発行に必要な値を受け取る（CIBA §11 の状態機械）。承認済み以外では `CibaGrantError`（`authorization_pending`、`slow_down`、`access_denied`、`expired_token`、`invalid_request`、`invalid_grant`、`unauthorized_client`）が投げられる。
[^2]: 新しいトークンには、登録された最初の鍵で署名する（`SigningKeyProvider` の契約）。
[^3]: ID トークンの署名鍵は、標準のグラントと同じ規則で選ぶ。登録された ID トークン用の鍵のうち、`alg` がクライアントの `id_token_signed_response_alg` と一致するものを使う（OIDC Dynamic Client Registration 1.0 §2）。鍵の集合の最初の鍵を使うと、ES256 で登録したクライアントに RS256 の ID トークンを渡すことになり、クライアントはそれを拒否する。`at_hash` も誤ったアルゴリズムで計算してしまう。
[^4]: アクセストークンの `aud` を、標準のグラントと同じ方針で組み立てる。UserInfo エンドポイントを常に含める（RFC 9068 §3）。CIBA §7.1 には `resource` パラメータがないので、ほかのオーディエンスは要求されない。
[^5]: ID トークンは必ず発行する。バックチャネル認証エンドポイントが `openid` スコープを必須にしているためである。CIBA §7.1 には `nonce` パラメータがなく、OIDC Core 1.0 §2 が `nonce` を求めるのは認証リクエストに `nonce` があったときだけなので、`nonce` は含めない。認可コードがないので、`c_hash` も含めない。ポーリングモードでは CIBA 固有のクレームも加えない（§10.3.1 の `auth_req_id` クレームは、プッシュモードでトークンを配信するメッセージのものである）。
[^6]: `scope` に `offline_access` があれば、リフレッシュトークンを発行する（OIDC Core 1.0 §11）。`offline_access` がここまで残るのは、バックチャネル認証エンドポイントの方針の確認で、このクライアントがリフレッシュトークンを持てると判定されたときだけである。エンドユーザーが通った承認画面が §11 の求める明示的な同意にあたるので、ここで確かめることはほかにない。
[^7]: `CibaGrantError` を、同じコードとステータスの `TokenEndpointError` にして投げ直す。`authorization_pending`、`slow_down`、`access_denied`、`expired_token` は RFC 6749 §5.2 の形のエラーで、ステータスは常に 400 である（CIBA §11）。401 になるのはクライアント認証の失敗だけで、それはこの分岐より前に core の `TokenError` として投げられる。
