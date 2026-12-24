## isMutualTlsClientAuthMethod

認証方式が、TLS のクライアント証明書で認証する方式なら true を返す。

`tls_client_auth` と `self_signed_tls_client_auth` に true を返す。

@spec RFC 8705 §2

## formUrlDecode

`+` を空白に戻し、パーセント符号化を復号して返す。

`Basic` 認証で送るクライアント ID とシークレットは、`application/x-www-form-urlencoded` の形式で符号化されている（RFC 6749 §2.3.1）。
この形式では、`+` が空白を表し、`%XX` の並びがパーセント符号化された文字を表す。
不正な `%` の並び（`%ZZ` など）があると、`decodeURIComponent()` が投げる `URIError` をそのまま投げる。

@spec RFC 6749 §2.3.1

## matchAuthScheme

スキームが一致すれば、ヘッダー値の認証情報部分を返す。

`Authorization` ヘッダーの値を最初の半角空白で分け、前半（スキーム名）と `scheme` をどちらも小文字にしてから比べる。
HTTP の認証スキームは大文字と小文字を区別しないためである。
後半の認証情報（base64 の値やトークンの値）は変換せずに返す。
空白を含まない値と、スキームが一致しない値には `null` を返す。

@spec RFC 7235 §2.1

## hasAuthScheme

認証スキームが `scheme` と一致すれば true を返す。

認証スキームは `Authorization` ヘッダーの値の最初の半角空白より前の部分で、大文字と小文字を区別せずに比べる。
空白を含まない値（`Basic` だけの値や空文字列）には false を返す。
スキームより後ろの認証情報は確かめないので、`Basic ` のように認証情報が空でも true を返す。

@spec RFC 7235 §2.1

## parseBasicClientCredentials

`Basic` 認証のクライアント ID とシークレットを返す。

`Authorization` ヘッダーの値のスキームが `Basic` なら、残りを base64 として復号し、UTF-8 の文字列として読む。
その文字列を最初の `:` で分け、前をクライアント ID、後ろをシークレットとして、それぞれを `application/x-www-form-urlencoded` の形式として復号する（RFC 6749 §2.3.1）。
スキームが `Basic` でない値、base64 として復号できない値、`:` を含まない値、不正な `%` の並びを含む値には `null` を返す。

@spec RFC 6749 §2.3.1

[^1]: `:` で分けてから、クライアント ID とシークレットをそれぞれ復号する（RFC 6749 §2.3.1）。先に復号すると、符号化された `:`（`%3A`）と区切りの `:` を区別できなくなる。

## extractClientCredentials

リクエストから認証情報と認証方式を取り出して返す。

返す認証方式は実際に使われた方式で、次のように決める。
- ボディに `client_assertion_type` と `client_assertion` があれば `private_key_jwt`（OIDC Core 1.0 §9）
- `Authorization: Basic` ヘッダーがあれば `client_secret_basic`
- ボディに `client_id` と `client_secret` があれば `client_secret_post`
- ボディに `client_id` だけがあり、`context.mutualTls` がその `client_id` のクライアントを証明書で認証していれば、その方式（`tls_client_auth` か `self_signed_tls_client_auth`、RFC 8705 §2）
- ボディに `client_id` だけがあれば `none`（パブリッククライアントが自分を示す場合）

`context.mutualTls` は、呼び出し側が証明書を照合した結果である（{@link MutualTlsClientAuthentication}）。
ほかの認証情報（クライアントアサーション、`Basic` ヘッダー、`client_secret`）を送ったリクエストでは、その認証情報の方式を返し、`mutualTls` は使わない。
`mutualTls` の `clientId` がボディの `client_id` と違うときも使わない（{@link selectMutualTlsClientAuthMethod}）。

1 つのリクエストで使える認証方式は 1 つだけなので、`Basic` ヘッダーとボディの `client_secret` を両方送ったリクエストは拒否する（OAuth 2.1 §2.3）。
クライアントアサーションと `Basic` ヘッダーか `client_secret` を一緒に送ったリクエストも、同じ理由で拒否する。
`private_key_jwt` では `client_id` を省略でき、そのときはアサーションの `sub` をクライアント ID とする（RFC 7521 §4.2）。
アサーションの署名とクレームはここでは確かめない（`sub` が `client_id` と一致することも含め、client-assertion.ts の関数が確かめる）。
ボディの `client_id` はクライアントを示す識別子で認証方式ではないので、`Basic` ヘッダーと一緒に送られても受け付ける。
その場合は、`Basic` ヘッダーのクライアント ID と一致することを確かめる。

空文字列の `client_secret` は、送られなかったものとして扱う（RFC 6749 §3.2）。
クライアント ID は、認証しないクライアントも送らなければならない（RFC 6749 §4.1.3）。

@spec OAuth 2.1 §2.3
@spec OIDC Core 1.0 §9
@spec RFC 7521 §4.2
@spec RFC 8705 §2
@throws {TokenError} `invalid_request`: `Basic` ヘッダーとボディの `client_secret` を両方送ったとき、ボディの `client_id` が `Basic` ヘッダーのクライアント ID と違うとき、クライアントアサーションをほかの認証方式と一緒に送ったとき、`client_assertion_type` と `client_assertion` の一方だけを送ったとき
@throws {TokenError} `invalid_client`: `Basic` ヘッダーの値を読み取れないとき、クライアント ID がないとき、`client_assertion_type` が JWT bearer でないとき、`client_id` のないリクエストのアサーションを読めないとき

[^2]: クライアントアサーションがあれば、`private_key_jwt` として読む（OIDC Core 1.0 §9、RFC 7521 §4.2）。
[^3]: ほかの認証方式と一緒に送ったリクエストを `invalid_request` で拒否する（OAuth 2.1 §2.3）。
[^4]: 空文字列の `client_secret` を、送られなかったもの（`undefined`）に置き換える。値のないパラメータは、リクエストから省かれたものとして扱わなければならない（RFC 6749 §3.2 の MUST）。ここで一度置き換えるので、複数方式の判定、認証方式の判定、後の検証で空文字列の扱いが食い違わない。
[^5]: `Basic` ヘッダーとボディの `client_secret` を両方送っていれば `invalid_request` を投げる（RFC 6749 §2.3、OAuth 2.1 §2.3）。1 つのリクエストで複数の認証方式を使ってはならない。ボディの `client_id` だけはクライアントを示す識別子で、認証方式ではない（RFC 6749 §3.2.1）。そのため判定にはボディの `client_secret`（`client_secret_post` の認証情報）の有無だけを使い、多くのクライアントライブラリが送る「`Basic` ヘッダーとボディの `client_id`」の組み合わせは拒否しない。空の `client_secret` は認証情報を含まないので、もう一つの認証方式には数えない。
[^6]: ボディの `client_id` が `Basic` ヘッダーのクライアント ID と違えば `invalid_request` を投げる（RFC 6749 §3.2.1）。`Basic` ヘッダーと一緒に送られた `client_id` は識別子として受け付けるが、食い違いはクライアントの設定の誤りや取り違えとして拒否する。
[^7]: クライアント ID がなければ `invalid_client` を投げる。パブリッククライアントもコンフィデンシャルクライアントもクライアント ID は必須で、認証しないクライアントも `client_id` を送らなければならない（RFC 6749 §4.1.3）。
[^8]: ほかの認証情報を何も送っていないリクエストで、呼び出し側がこのクライアントを証明書で認証していれば、その方式を使われた方式とする（RFC 8705 §2）。

## selectMutualTlsClientAuthMethod

証明書で認証した結果が `clientId` のクライアントのものなら、その認証方式を返す。

`mutualTls` が無いとき、または `mutualTls.clientId` が `clientId` と違うときは `undefined` を返す。
証明書で認証するクライアントは、リクエストに `client_id` を入れて自分を示す（RFC 8705 §2）。
別のクライアントの証明書で認証した結果を、リクエストが示したクライアントの認証に使わないために、二つの `client_id` が同じことを確かめる。

@spec RFC 8705 §2

## validateClientAuthMethod

使われた認証方式を、クライアントの登録と照合する。

登録された方式（`tokenEndpointAuthMethods`）がなければ、既定の `client_secret_basic` だけが登録されているものとして扱う。

登録が `none`（パブリッククライアント）なら、使われた方式も `none` であること、つまり認証情報を何も提示していないことを求める。
認証情報を提示していれば拒否し、パブリッククライアントをコンフィデンシャルクライアントと取り違えるのを防ぐ。

登録がコンフィデンシャルクライアントの方式なら、`client_secret` の提示を求めたうえで（使われた方式が `private_key_jwt` か、証明書で認証する方式のときは求めない）、使われた方式が登録された方式のどれかであることを確かめる。
登録されていない方式を拒否するのは、認証方式のダウングレードを防ぐためである。

証明書で認証する方式（`tls_client_auth`、`self_signed_tls_client_auth`）だけを登録したクライアントのリクエストは、証明書で認証した結果が無ければ、使われた方式が `none` になり、ここで拒否される。
証明書を照合する呼び出し側を持たない OP でも、そのクライアントは認証されない。

@spec OIDC Core 1.0 §9
@spec RFC 7591 §2
@spec RFC 8705 §2
@throws {TokenError} `invalid_client`: 使われた方式が登録されていないとき、またはコンフィデンシャルクライアントが `client_secret` を提示していないとき（`private_key_jwt` と、証明書で認証する方式を除く）
@throws {Error} 登録で `none` をほかの方式と並べているとき（{@link selectRegisteredClientAuthMethods}）

[^9]: パブリッククライアント（登録した方式が `none`）は、使われた方式が `none` であることだけを確かめて返る（RFC 6749 §2.1、§3.2.1、OAuth 2.1 §2.4）。パブリッククライアントは `client_id` だけで自分を示し、クライアント認証をしない。認証情報を提示していれば、使われた方式が `none` と一致しないので拒否し、コンフィデンシャルクライアントとの取り違え（昇格やダウングレード）を防ぐ。
[^10]: `private_key_jwt` は `client_secret` を使わない。使われた方式が登録されていることだけを確かめ、アサーションの検証は client-assertion.ts の関数に任せる（OIDC Core 1.0 §9）。
[^11]: 証明書で認証する方式も `client_secret` を使わない（RFC 8705 §2）。使われた方式が登録されていることだけを確かめる。証明書の照合は、呼び出し側が済ませている（`MutualTlsClientAuthentication`）。
[^12]: コンフィデンシャルクライアントが `client_secret` を提示していなければ `invalid_client` を投げる。
[^13]: 使われた認証方式が登録された方式のどれでもなければ `invalid_client` を投げ、認証方式のダウングレードを防ぐ。

## verifyClientSecret

`client_secret` を登録値と定数時間で照合する。

パブリッククライアント（登録した方式が `none`）には照合するシークレットがないので、何も確かめずに返る。
`clientSecretHash` が登録されていれば、提示値のハッシュをその値と比べ、`clientSecret` は使わない（{@link verifyClientSecretHash}）。
登録されていなければ、提示値を `clientSecret` と比べる（{@link verifyClientSecretValue}）。
どちらの場合も、シークレットを提示しないコンフィデンシャルクライアントは拒否するので、シークレットを持たない `private_key_jwt` のクライアントはこの関数では認証できない（クライアントアサーションの検証が要る。OIDC Core 1.0 §9）。
証明書で認証するクライアント（RFC 8705 §2）も同じで、証明書で認証したリクエストには、この関数を呼ばない。

@spec OAuth 2.1 §7.4.1
@spec RFC 6749 §10.10
@throws {TokenError} `invalid_client`: 提示値がないとき、または提示値が登録値と一致しないとき
@throws {Error} 登録で `none` をほかの方式と並べているとき（{@link selectRegisteredClientAuthMethods}）

## hashClientSecret

シークレットの SHA-256 ハッシュを base64url で返す。

返す値は、クライアントを登録するときに {@link TokenClientInfo.clientSecretHash} に保存する値である。
base64url の末尾にパディング（`=`）は付けない。

## validateSingleClientAuthMethod

`Basic` ヘッダーと `client_secret` の併用を拒否する。

1 つのリクエストで使える認証方式は 1 つだけなので、`Basic` ヘッダーとボディの `client_secret` の両方があれば拒否する。
空文字列の `client_secret` は、送られなかったものとして扱う（RFC 6749 §3.2）。

@spec OAuth 2.1 §2.3
@throws {TokenError} `invalid_request`: `Basic` ヘッダーがあり、ボディに空でない `client_secret` もあるとき

## extractClientAssertion

ボディのクライアントアサーションを返し、送られていなければ `undefined` を返す。

`client_assertion_type` と `client_assertion` は組で送る（RFC 7521 §4.2）。
空文字列の値は、送られなかったものとして扱う（RFC 6749 §3.2）。
`client_assertion_type` は JWT bearer（`urn:ietf:params:oauth:client-assertion-type:jwt-bearer`、RFC 7523 §2.2）だけを受け付ける。

@spec RFC 7521 §4.2
@spec RFC 7523 §2.2
@throws {TokenError} `invalid_request`: 二つの一方だけが送られたとき
@throws {TokenError} `invalid_client`: `client_assertion_type` が JWT bearer でないとき

## validateClientAssertionNotCombined

クライアントアサーションと、ほかの認証方式（`Basic` ヘッダーかボディの `client_secret`）の併用を拒否する。

1 つのリクエストで使える認証方式は 1 つだけである（OAuth 2.1 §2.3）。
空文字列の `client_secret` は、送られなかったものとして扱う（RFC 6749 §3.2）。

@spec OAuth 2.1 §2.3
@throws {TokenError} `invalid_request`: `Basic` ヘッダーか空でない `client_secret` があるとき

## resolveClientAssertionClientId

クライアントアサーションで認証するリクエストのクライアント ID を返す。

ボディに `client_id` があればそれを返す。
なければ、アサーションの `sub`（RFC 7523 §3 で `client_id` と同じ値）を返す（RFC 7521 §4.2 で `client_id` は省略できる）。
この時点では署名を確かめていないので、返した値でクライアントを引いたあと、アサーションの検証で `iss` と `sub` が一致することを確かめる。

@spec RFC 7521 §4.2
@spec RFC 7523 §3
@throws {TokenError} `invalid_client`: `client_id` がなく、アサーションを読めないか `sub` が空でない文字列でないとき

## validateClientIdConsistency

ボディと `Basic` の `client_id` の一致を検証する。

`Basic` ヘッダーと一緒にボディで送られた `client_id` は識別子として受け付けるが、`Basic` ヘッダーのクライアント ID と違えば拒否する。
ボディの `client_id` が省略されていれば、何も確かめない。

@spec RFC 6749 §3.2.1
@throws {TokenError} `invalid_request`: ボディの `client_id` が `Basic` ヘッダーのクライアント ID と違うとき

## requireClientId

クライアント ID があればそのまま返す。

認証しないパブリッククライアントも `client_id` を送らなければならないので、どの認証方式でも必須として確かめる。

@spec RFC 6749 §4.1.3
@throws {TokenError} `invalid_client`: クライアント ID が `undefined` か空文字列のとき

## selectPresentedClientAuthMethod

リクエストが実際に使った認証方式を返す。

次の順に判定する。
- `Basic` ヘッダーがあれば `client_secret_basic`
- シークレットがあれば `client_secret_post`
- どちらもなければ `none`

登録された方式との照合はしない（{@link validateClientAuthMethod} が行う）。

## selectRegisteredClientAuthMethods

クライアントが使ってよい認証方式の一覧を返す。

`tokenEndpointAuthMethods` が登録されていれば、その複製を返す。
登録されていなければ、既定の `client_secret_basic` だけの一覧を返す。

@spec OIDC Core 1.0 §9
@spec RFC 7591 §2
@throws {Error} 登録で `none` をほかの方式と並べているとき（パブリッククライアントかどうかが決まらないため）

## isPublicTokenClient

パブリッククライアントなら true を返す。

パブリッククライアントは登録した方式が `none` のクライアントで、クライアント認証をせず、`client_id` だけで自分を示す。
方式が登録されていなければ、既定の `client_secret_basic` として扱うので false を返す。

@spec OAuth 2.1 §2.4
@spec RFC 7591 §2
@throws {Error} 登録で `none` をほかの方式と並べているとき（{@link selectRegisteredClientAuthMethods}）

## requireClientSecret

`client_secret` が提示されていればそのまま返す。

コンフィデンシャルクライアントが `client_secret` を提示したことを確かめるために使う。

@throws {TokenError} `invalid_client`: `client_secret` が `undefined` か空文字列のとき

## validateClientAuthMethodAllowed

使われた認証方式が登録の一覧にあるかを検証する。

一覧にない方式を拒否するのは、認証方式のダウングレードや、パブリッククライアントとコンフィデンシャルクライアントの取り違えを防ぐためである。

@spec OIDC Core 1.0 §9
@throws {TokenError} `invalid_client`: 使われた方式が `registeredMethods` にないとき

## verifyClientSecretValue

提示されたシークレットを登録値と定数時間で比べる。

シークレットが `undefined` か空文字列なら比べずに拒否するので、シークレットを登録していないクライアント（`private_key_jwt` のクライアントなど）は、シークレットを提示しないリクエストでも通らない。
登録値が `undefined` なら空文字列として比べるので、どの提示値とも一致しない。
`validateClientAuthMethod` はシークレットの方式でだけ提示を求めるので、この関数はそれに頼らず自分で拒否する（OIDC Core 1.0 §9 の `private_key_jwt` は、シークレットの照合で代えられない）。

@spec OAuth 2.1 §7.4.1
@spec RFC 6749 §10.10
@spec OIDC Core 1.0 §9
@throws {TokenError} `invalid_client`: シークレットがないとき、または提示値と登録値が一致しないとき

## verifyClientSecretHash

シークレットのハッシュを登録値と定数時間で比べる。

提示されたシークレットを {@link hashClientSecret} でハッシュにしてから、登録されたハッシュと比べる。
シークレットが `undefined` か空文字列なら比べずに拒否するので、空文字列のハッシュが登録されていても、シークレットを提示しないリクエストは通らない。

@spec OAuth 2.1 §7.4.1
@spec RFC 6749 §10.10
@throws {TokenError} `invalid_client`: シークレットがないとき、またはハッシュが一致しないとき
