## validateDeviceGrantAllowed

クライアントがデバイス認可グラントを使えるか確かめる。

登録したグラントタイプ（`grantTypes`）に {@link DEVICE_CODE_GRANT_TYPE} がなければ、`unauthorized_client` を投げる（RFC 6749 §5.2）。

@spec RFC 6749 §5.2
@throws {DeviceAuthorizationError} `unauthorized_client`: クライアントがデバイスコードのグラントタイプを登録していないとき。

## validateDeviceAuthorizationScope

`scope` を検証し、重複を除いた値の配列を返す。

値は空白で区切り、重複は最初に現れたものだけを残す。
この扱いは core の `validateAuthorizationScope` と同じで、`options.requireOpenIdScope` の意味も同じである。

`options.requireOpenIdScope` が `true`（既定）なら、認可エンドポイントと同じく OpenID Connect のリクエストだけを受け付ける。
`scope` がないか空白だけなら `invalid_request` を、`openid` を含まなければ `invalid_scope` を投げる。

`false` なら、`openid` のないリクエストも受け付ける。
RFC 8628 §3.1 では `scope` を省略できる（OPTIONAL）が、この OP は既定のスコープを持たないので、`scope` がないか空白だけなら `invalid_scope` を投げる（RFC 6749 §3.3）。
`scope` の省略に対応しないのは、既知の制限である。

@spec RFC 8628 §3.1
@spec RFC 6749 §3.3
@throws {DeviceAuthorizationError} `invalid_request`: `openid` を必須にしていて、`scope` がないか空白だけのとき。
@throws {DeviceAuthorizationError} `invalid_scope`: `openid` を必須にしていて `scope` に `openid` がないとき、または `openid` を必須にしておらず `scope` がないか空白だけのとき。

## applyOfflineAccessPolicy

`scope` から許可しない `offline_access` を除いて返す。

許可条件を満たさない `offline_access` は、エラーにせず無視する（OIDC Core 1.0 §11）。
デバイスフローでは検証の画面（`/device`）での承認がそのまま明示的な同意になるので、許可条件は「`refresh-token` 機能が有効である」と「クライアントがグラントタイプ `refresh_token` を登録している」の 2 つだけで、`prompt=consent` に当たる前提は課さない。

両方を満たせば `scope` をそのまま返し、満たさなければ `offline_access` を除いた新しい配列を返す。

@spec OIDC Core 1.0 §11

## createDeviceAuthorizationRecord

デバイスコードとユーザーコードを発行し、保存して返す。

デバイスコードは 32 バイト（256 ビット）の乱数で、ユーザーコードは {@link generateUniqueUserCode} でストアにまだないものを作る。
レコードは状態を `pending` にし、有効期限を `now`（既定は現在時刻）の `expiresIn` 秒後にしてストアに保存し、そのレコードを返す。

@throws {Error} ユーザーコードが決められた回数続けて既存のコードと衝突したとき（生成されたコードは 500 で応答する）。

## buildDeviceAuthorizationResponse

デバイス認可レスポンスのボディを作って返す。

`verification_uri` は `issuer` に `/device` を付けた URL で、`verification_uri_complete` はそれに表示形式の `user_code` をクエリとして付けた URL である。
`user_code` には表示形式（`XXXX-XXXX`）の値を、`expires_in` には発行から有効期限までの秒数を入れる。

`verification_uri_complete` は省略できる（OPTIONAL）が、常に返す。
`user_code` がクエリに入るので、ユーザーのブラウザの履歴や中間のプロキシのログに残ることがあるが、`user_code` は一度しか使えず有効期間も短いので、承認の操作をした本人以外には価値がない。

@spec RFC 8628 §3.2

## processDeviceAuthorizationRequest

リクエストを検証して保存し、`device_code` などを返す。

デバイス認可エンドポイントの処理を 1 つにまとめた関数で、{@link validateDeviceGrantAllowed}、{@link validateDeviceAuthorizationScope}、{@link applyOfflineAccessPolicy}、{@link createDeviceAuthorizationRecord}、{@link buildDeviceAuthorizationResponse} を仕様の順に呼ぶだけである。
生成されたコードは通常この関数を使わずにこれらの関数を順に呼び、検証を差し替えたり除いたりできるようにしている。
`expiresIn` と `interval` を省略すると、{@link DEFAULT_DEVICE_CODE_EXPIRES_IN}（600 秒）と {@link DEFAULT_POLL_INTERVAL}（5 秒）を使う。
`requireOpenIdScope` は {@link validateDeviceAuthorizationScope} にそのまま渡し、省略すると `openid` を必須にする。

@spec RFC 8628 §3.1
@spec RFC 8628 §3.2
@throws {DeviceAuthorizationError} `unauthorized_client`: クライアントがデバイスコードのグラントタイプを登録していないとき。
@throws {DeviceAuthorizationError} `invalid_request`: `openid` を必須にしていて、`scope` がないか空白だけのとき。
@throws {DeviceAuthorizationError} `invalid_scope`: `openid` を必須にしていて `scope` に `openid` がないとき、または `openid` を必須にしておらず `scope` がないか空白だけのとき。
@throws {Error} ユーザーコードが決められた回数続けて既存のコードと衝突したとき。
