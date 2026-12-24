## isClientJwksUriError

`error` が {@link ClientJwksUriError} なら `true` を返す。

クラスではなく形（`Error` で、`name` が `ClientJwksUriError`）で判定する。
`instanceof` は、core を 2 度読み込む構成で偽になるからである。
Next.js の本番ビルドは instrumentation と Route Handler を別のバンドルにするため、プロセスで共有するキャッシュをどちらかの core で作ると、そのキャッシュが投げたエラーのクラスは、もう一方が import したクラスと別のオブジェクトになる。

## validateClientJwksUri

`uri` が OP の取得してよい宛先なら `uri` をそのまま返し、そうでなければ `ClientJwksUriError` を投げる。

次をすべて満たす宛先だけを通す。
- 絶対 URL で、2048 文字以内で、空白と制御文字を含まない
- スキームが `https` である（`policy.allowInsecure` のときは `http` も通す）
- フラグメント（空のものも含む）と userinfo を含まない
- ホストが `localhost`（`*.localhost` を含む）や、ループバック・私設・リンクローカルの IP リテラルでない（`policy.allowInsecure` のときは通す）。IPv4 は `0.0.0.0/8`、`10.0.0.0/8`、`127.0.0.0/8`、`169.254.0.0/16`、`172.16.0.0/12`、`192.168.0.0/16`、IPv6 は `::/96`（`::` と `::1` を含む）、IPv4 射影（`::ffff:0:0/96`）、`fc00::/7`、`fe80::/10` を通さない

鍵の取得先を SSRF の踏み台にしないための検査である。
ホストは WHATWG URL の解析後の値で判定するので、`0x7f.1` や `2130706433` のような別の表記も `127.0.0.1` として拒否する。
DNS 名の解決先は検査しない（Web 標準の API では解決結果を得られない）。
解決先まで縛るときは、egress プロキシ経由の fetch を注入する。

@spec RFC 8725 §3.10
@spec RFC 9101 §10.4.1
@throws {ClientJwksUriError} 宛先が上のどれかを満たさないとき

[^1]: URL の解析はこれらの文字の一部を黙って取り除くので、取得する URI が登録した URI と食い違うおそれがある。
[^2]: 空のフラグメント（`...#`）では `URL.hash` が空になるので、文字列で確かめる。

## authorityOf

絶対 URI の、書かれたままのオーソリティ（`//` の後ろから、パス、クエリ、フラグメントの手前まで）を返し、`//` がなければ空文字を返す。

## isBlockedHost

URL のホスト名が、`jwks_uri` に使わせない宛先なら `true` を返す。

使わせないのは、`localhost` とその下の名前（末尾のドットは無視する）と、ループバック・私設・リンクローカルの IPv4 と IPv6 のリテラルである。
角かっこで囲んだホストが IPv6 として読めないときも使わせない。
ほかの名前は通す。この検査が見るのは名前で、名前の解決先ではないからである。

@spec RFC 6761 §6.3

[^3]: `localhost` とその下の名前は、ループバックアドレスに解決される（RFC 6761 §6.3）。

## parseIpv4Octets

ドット区切りの 10 進の IPv4 アドレスの 4 つのオクテットを返し、IPv4 アドレスでない（部分の数が違う、4 桁以上の部分がある、255 を超えるオクテットがある）ときは `undefined` を返す。

## isBlockedIpv4

IPv4 アドレス（オクテットの配列）が `0.0.0.0/8`、`10.0.0.0/8`、`127.0.0.0/8`、`169.254.0.0/16`、`172.16.0.0/12`、`192.168.0.0/16` のどれかに入れば `true` を返す。

## parseIpv6Groups

角かっこを除いた IPv6 アドレスの 8 つの 16 ビットのグループを返し、IPv6 アドレスでなければ `undefined` を返す。

WHATWG URL の解析はホストを圧縮した 16 進で書くが、末尾がドット区切りの IPv4 の形（`::ffff:127.0.0.1`）も読むので、検査はその書き方に頼らない。

[^4]: "::ffff:" は "::ffff" にし、"::" だけのときはそのまま残す。

## isBlockedIpv6

IPv6 アドレス（8 つのグループ）が `::/96`（`::`、`::1`、IPv4 互換アドレス）、`::ffff:0:0/96`（IPv4 射影）、`fc00::/7`（ユニークローカル）、`fe80::/10`（リンクローカル）のどれかに入れば `true` を返す。

## isJsonObject

解析した JSON の値が、`null` でも配列でもないオブジェクトなら `true` を返す。

## parseClientJwkSet

`jwks_uri` から得た文書を検査し、署名の検証に使える公開鍵だけの新しい JWK Set を返す。

次のときは、文書全体を拒否して `ClientJwksUriError` を投げる。
- `keys` が配列の JSON オブジェクトでないとき
- 鍵の数が `options.maxKeys`（既定 32）を超えるとき
- 秘密鍵のメンバー（`d`、`p`、`q`、`dp`、`dq`、`qi`、`oth`、`k`）か `kty: "oct"` を含む鍵が 1 つでもあるとき。OIDC Dynamic Client Registration 1.0 §2 は含めることを禁じており、秘密鍵を公開してしまった RP に気づかせる

RSA と EC 以外の鍵、`use` が `sig` 以外の鍵、使える alg を決められない鍵（{@link resolveJwkSigningAlg}）、2048 ビット未満の RSA 鍵、鍵のメンバーを欠く鍵、文字列でない `kid` の鍵、JSON オブジェクトでない要素は、捨てて残りを使う（理解できない JWK は無視する）。
残った鍵は、理解するメンバー（`kty`、`kid`、`use`、`alg`、`n`、`e`、`crv`、`x`、`y`、`x5c`）だけを選び、`use: "sig"` と決めた `alg` を補った新しいオブジェクトにする。
`x5c`（証明書のチェーン、RFC 7517 §4.7）は、空でない base64 の文字列だけの、空でない配列のときに残し、それ以外の形なら `x5c` だけを捨てて鍵は残す（{@link readJwkCertificateChain}）。
自己署名の証明書で認証するクライアント（RFC 8705 §2.2.2）は、`jwks_uri` の JWK の `x5c` で証明書を伝える。

@spec RFC 7517 §5
@spec RFC 7517 §4.7
@spec OIDC Dynamic Client Registration 1.0 §2
@spec RFC 7518 §3.3
@throws {ClientJwksUriError} 文書が JWK Set でないとき、鍵が多すぎるとき、秘密鍵か対称鍵を含むとき

## toSigningJwk

JWK Set の要素を、OP が署名の検証に使える形に正規化した新しい鍵を返し、使えない鍵なら `undefined` を返す。

## readJwkCertificateChain

JWK の `x5c` の値が証明書のチェーンの形なら、その複製を返し、そうでなければ `undefined` を返す。

`x5c` は、証明書の DER を base64 にした文字列の配列で、最初の要素がその鍵の証明書である（RFC 7517 §4.7）。
空でない配列で、どの要素も空でない base64 の文字列（`+` と `/` を使い、末尾に `=` を 2 つまで付けられる）のときだけ、その形とする。
base64url の文字（`-` と `_`）を含む値、文字列でない要素、空の配列、配列でない値には `undefined` を返す。
証明書の中身（X.509）は解析せず、最初の証明書の鍵が JWK のほかのメンバーの鍵と同じかどうかも確かめない。

@spec RFC 7517 §4.7

## hasRsaModulusOfAtLeast

base64url の RSA の法 `n` が `bits` ビット以上なら `true` を返し、`n` が base64url でなければ `false` を返す。

[^5]: `n` が base64url でない。

## resolveClientJwksTtlSeconds

`jwks_uri` の応答のヘッダーから、取得した鍵を使ってよい期限（秒）を決めて返し、設定の値が正しくなければ `TypeError` を投げる。

`Cache-Control` を、引用符の中のカンマに注意してディレクティブに分け、名前を小文字にして読む。
- `no-store` か `no-cache` があれば、下限を返す。どちらも再利用を禁じるが、1 リクエストごとの外部への取得を防ぐため、下限のあいだは使う。下限を 0 にすれば仕様どおりになる
- `max-age` が 1 つで、値（引用符付きも受け付ける）が数字だけなら、その値を使う。2147483648 を超える値は 2147483648 とみなす。`Age` の最初の値が 0 以上の整数なら引き、0 未満は 0 にする
- `max-age` が重複しているか値が正しくなければ、古くなった（stale）応答とみなして下限を返す
- `max-age` がなければ `policy.ttlSeconds` を使う。`Expires` と `s-maxage` は読まない

最後に、下限（`policy.minTtlSeconds`）と上限（`policy.maxTtlSeconds`）の範囲に丸める。

@spec RFC 9111 §5.2
@spec RFC 9111 §5.2.2.4 / §5.2.2.5
@spec RFC 9111 §1.2.2
@spec RFC 9111 §5.1
@spec RFC 9111 §4.2.1
@throws {TypeError} 設定の値が負か NaN のとき、下限が上限より大きいとき

## parseDeltaSeconds

数字だけの delta-seconds の値を秒数にして返し（`MAX_DELTA_SECONDS` で頭打ちにする）、値がないか数字だけでなければ `undefined` を返す。

@spec RFC 9111 §1.2.2

## parseCacheControl

`Cache-Control` ヘッダーのディレクティブを、出てきた順に、名前を小文字にし、値があれば引用符を外して返し、ヘッダーがなければ空の配列を返す。

構文は `Cache-Control = #cache-directive`、`cache-directive = token [ "=" ( token / quoted-string ) ]` で、引用符の中のカンマはディレクティブを区切らない。

@spec RFC 9111 §5.2

## unquote

quoted-string なら引用符とエスケープを外した値を返し、token ならそのまま返す。

@spec RFC 9110 §5.6.4

## FetchClientJwkSetOptions.fetch

取得に使う fetch。既定は `globalThis.fetch`。egress プロキシ経由の fetch やテストのスタブを渡す

## fetchClientJwkSet

`jwks_uri` から JWK Set を 1 回取得し、署名用の公開鍵だけに正規化した JWK Set と、鍵を使ってよい期限（秒）を返す。

キャッシュは持たない（キャッシュは {@link createClientJwksUriCache}）。
宛先を {@link validateClientJwksUri} で検査してから、`GET` で、`Accept: application/jwk-set+json, application/json`、`redirect: 'manual'`、`signal: AbortSignal.timeout(timeoutMs)` を付けて取得する。
リダイレクトには従わない。リダイレクト先は宛先の検査を通っていないからである。
応答の `Content-Type` は見ずに JSON として読む。

200 以外（3xx を含む）の応答、`Content-Length` が上限を超える応答、読み進めて上限を超えた本文、JSON でない本文、JWK Set でない文書は、どれも `ClientJwksUriError` にする。
取得先の検査とタイムアウトは、RFC 9101 §10.4.1 / §10.4.2 の考え方による。

@spec RFC 7517 §8.5.1
@spec RFC 9101 §10.4.1 / §10.4.2
@throws {ClientJwksUriError} 宛先の検査、取得、応答の検査のどれかに失敗したとき

[^6]: `redirect: 'error'` は、すべての実行環境の fetch が受け付けるわけではない（Cloudflare Workers）。そのため `manual` にし、リダイレクトは 3xx（か opaqueredirect）の応答として下で拒否する。

## errorNameOf

投げられた値の名前（`TimeoutError`、`TypeError` など）を返し、名前がなければ `Error` を返す。

エラーのメッセージに失敗の種類だけを載せ、元のメッセージは載せないために使う。

## discardBody

読まない応答の本文を取り消し、取り消しに失敗しても何もしない。

## readBodyWithin

応答の本文を UTF-8 の文字列として読んで返し、`maxBytes` を超えた時点で読むのをやめて `ClientJwksUriError` を投げる。

本文がなければ空文字を返す。
読んでいるあいだに失敗したとき（タイムアウトのシグナルによる中断を含む）と、UTF-8 として読めないときも `ClientJwksUriError` を投げる。

@throws {ClientJwksUriError} 本文が `maxBytes` を超えたとき、読めなかったとき、UTF-8 でないとき

[^7]: タイムアウトのシグナルは、読んでいる途中の本文も中断する。

## ClientJwksUriCache.load

`jwks_uri` の JWK Set を返す。期限内ならキャッシュから答え、期限切れなら取得する。
ヒントの kid がキャッシュに無ければ、前回の取得から `refetchIntervalSeconds` が過ぎているときに
取り直す（OIDC Core 1.0 §10.1.1）。設定は呼び出しごとに受け取る。

## createClientJwksUriCache

`jwks_uri` ごとに JWK Set を覚えておくキャッシュを作って返す。

作ったキャッシュの `load()` は、次のように答える。
- 期限内で、手がかりの `kid` を含んでいれば（`kid` のない手がかりでも）、キャッシュから答える
- 期限内でも `kid` がなく、前回の取得から `refetchIntervalSeconds` が過ぎていれば、取り直す。`kid` のない手がかりでは取り直さない
- 期限内の取り直しに失敗したときは、有効なキャッシュを残してそれで答える（期限内の鍵は失効していない）
- 期限切れで取得に失敗したときは、失敗を `refetchIntervalSeconds` のあいだ覚えて、そのあいだは取得せずに投げる。期限切れの鍵は使わない
- 同じ `jwks_uri` への同時の取得は 1 本にまとめ、`maxEntries` を超えたら古い順に捨てる

宛先は呼び出しごとに、その呼び出しの方針で検査してから答える。
設定の値も呼び出しごとに受け取るので、プロセスで共有するキャッシュでも、利用者の上書きがそのまま効く。

@spec OIDC Core 1.0 §10.1.1

## copyOf

同じ鍵を持つ新しい JWK Set を返し、受け取った側が `keys` の配列を書き換えてもキャッシュが変わらないようにする。

## withClientJwksUriKeys

`purposes` の用途では `jwks_uri` を登録したクライアントに `jwks_uri` の鍵を返し、それ以外は `base` に任せる `ClientKeyResolver` を作って返す。

作ったリゾルバの `findClientKeys()` は、`purposes` に含まれる用途で `findJwksUri(clientId)` が URI を返したら、`load(uri, hint)` の結果だけを返す。
そのとき `base` の鍵は読まない（鍵の出どころを 1 つにする）。
それ以外の用途と、`jwks_uri` のないクライアントには、`base.findClientKeys(clientId, purpose, hint)` の結果を返す。

`load` には、{@link createClientJwksUriCache} の `load` に設定を添えたものを渡す。

## ClientJwksUriKeyOptions.findJwksUri

Return the jwks_uri the client registered, or undefined when it has none.

## ClientJwksUriKeyOptions.load

Load the URI's keys, refreshing for an unknown kid according to the cache policy.
