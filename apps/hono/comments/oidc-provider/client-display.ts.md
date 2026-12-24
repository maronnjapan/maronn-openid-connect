## resolveClientDisplay

`clientId` のクライアントを `clientResolver` で探し、ログイン画面と同意画面に表示する内容を返す。

クライアントが見つからないときと、何も登録していないときは、`clientId` だけを返す（画面は `client_id` を表示する）。
表示する URL は {@link selectClientDisplayUri} で選び、`https` でないもの（`config.allowInsecureClientDisplayUris` のときは `http` も通す）を落とす。
`config.requireClientDisplayUriHostMatch` が有効なら、`logo_uri` と `policy_uri` は、ホストがクライアントの `redirect_uris` のどれかのホストと一致するときだけ表示する（OIDC Dynamic Client Registration 1.0 §9.1）。

@spec OIDC Dynamic Client Registration 1.0 §2
@spec OIDC Dynamic Client Registration 1.0 §9.1

## selectClientDisplayUri

画面に表示してよい URL なら `uri` を返し、そうでなければ `undefined` を返す。

表示してよいのは、URL として読めて、スキームが `https`（`policy.allowInsecure` のときは `http` も）の URL である。
`javascript:` や `data:` のような、リンクや画像にすると危険なスキームはどれも落ちる。
`policy.allowedHosts` があれば、ホストがそのどれかと一致する URL だけを通す。

@spec OIDC Dynamic Client Registration 1.0 §2
@spec OIDC Dynamic Client Registration 1.0 §9.1

## hostsOf

URL のホスト（ポートを含む）を、重複なく返す。URL として読めない値は飛ばす。
