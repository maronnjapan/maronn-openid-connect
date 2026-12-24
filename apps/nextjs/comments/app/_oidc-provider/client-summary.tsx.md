## clientDisplayName

画面に表示するクライアントの名前を返す。

`client_name` があればそれを、なければ `client_id` を返す（OIDC Dynamic Client Registration 1.0 §2）。

@spec OIDC Dynamic Client Registration 1.0 §2

## ClientSummary

認可を求めるクライアントのロゴと、画面の文（`children`）と、ポリシーと利用規約のリンクを描画する。

画面の文には、クライアントの名前（{@link clientDisplayName}）を入れる。
`logo_uri` は画像（`img`）に、`policy_uri`、`tos_uri`、`client_uri` はリンク（`a`、新しいタブで開き、参照元を送らない）にする（OIDC Dynamic Client Registration 1.0 §2）。
URL は、client-display.ts が表示してよいものに絞ってから渡す。
値はどれも React が属性と本文でエスケープする。

@spec OIDC Dynamic Client Registration 1.0 §2
