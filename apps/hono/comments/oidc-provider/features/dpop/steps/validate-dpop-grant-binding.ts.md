## validateDpopGrantBinding

提示された認可コードかリフレッシュトークンが DPoP の鍵に束縛されていれば、DPoP proof が同じ鍵のものであることを確かめる。

束縛した鍵は、保存したレコードの `cnf.jkt` にある。
リフレッシュトークンは、パブリッククライアントが DPoP proof を送って得たときに束縛されている（RFC 9449 §5）。
認可コードは、認可リクエストの確認（`cnf`）を引き継いだときに束縛されている（RFC 9449 §10）。
DPoP proof がないか、別の鍵の DPoP proof なら `invalid_grant` で拒否する。

グラントを検証するステップより前に実行するので、拒否したリクエストでは、認可コードを使用済みにせず、トークンを発行せず、リフレッシュトークンもローテーションしない。
使用済みのもの、別のクライアントのもの、見つからないものは確かめず、後のグラントの検証に任せる。
使用済みのコードやトークンの再提示は、グラントの検証がそのグラントのトークンを失効させる（OAuth 2.1 §4.1.2 / §4.3.1）ので、ここで先に拒否しない。

@spec RFC 9449 §5
@spec RFC 9449 §10
@throws {TokenEndpointError} 400 の `invalid_grant`: 束縛した鍵の DPoP proof がないとき

## boundGrantRecordOf

トークンリクエストが提示した認可コードかリフレッシュトークンの、保存したレコードを返す。

`grant_type` が `authorization_code` なら `code` の、`refresh_token` なら `refresh_token` のレコードを返す。
ほかのグラントと、見つからないものには `undefined` を返す。
