## IdJagRedemptionContext.now

現在時刻。テストと決定的な期限計算のために注入できる

## authorizeIdJagRedemptionClient

`jwt-bearer` を使えないクライアントなら例外を投げる。

クライアントの `grantTypes` に `jwt-bearer` のグラントタイプ（`urn:ietf:params:oauth:grant-type:jwt-bearer`）がないとき、またはパブリッククライアントのときに、`unauthorized_client` の {@link IdJagError} を投げる。

RFC 7521 §4.1 は、アサーションを認可グラントとして使うときのクライアント認証を必須としていない。
一方、ID-JAG draft §4.4.1 は ID-JAG の `client_id` クレームがリクエストで認証したクライアントと一致することを求め（MUST）、§9.1 はコンフィデンシャルクライアントに限ることを推奨（SHOULD）している。
この機能は、それをパブリッククライアントの拒否まで強めている（発行側と同じ設計上の判断）。

@throws {IdJagError} `unauthorized_client`: `jwt-bearer` のグラントタイプが登録されていないとき、またはパブリッククライアントのとき
@spec ID-JAG draft §4.4.1
@spec ID-JAG draft §9.1

[^1]: `grantTypes` が登録されていなければ、`['authorization_code']` として扱う（RFC 7591 §2）。そのため、ID-JAG を引き換えられるのは、`jwt-bearer` の URN を明示的に登録したクライアントだけである。

## parseIdJagRedemptionParams

`jwt-bearer` のパラメータを検証し、必要な値を返す。

`assertion` がないとき、または `authorization_details` があるときは、`invalid_request` の {@link IdJagError} を投げる。
パラメータの値は前後の空白を取り除いて使い、空文字列や空白だけの値は、送られなかったものとして扱う。

@throws {IdJagError} `invalid_request`: `assertion` がないとき、または `authorization_details` があるとき
@spec RFC 7523 §2.1

[^2]: `authorization_details`（RFC 9396）には対応していないので、発行側と同じく明示的に拒否する（この機能の対象外）。

## verifyIdJagAssertion

アサーションの ID-JAG を検証し、ペイロードを返す。

RFC 7521 §5.2 の一般的な規則に加えて、ID-JAG draft §4.4.1 の処理の規則を、次の順に確かめる。
1. コンパクト形式の JWS として、構造が正しいこと。
2. `typ` が `oauth-id-jag+jwt` であること（RFC 8725 §3.11 の明示的な型付け）。
   RFC 7515 §4.1.9 に従い、`application/` の接頭辞と、大文字と小文字の違いは許す。
3. `alg` があり、`none` でないこと。
   外部から鍵を取得するヘッダー（`jku`、`x5u`、`jwk`、`x5c`）がないこと。
4. `iss` が信頼する IdP のどれかと一致し、この OP の `issuer` とは異なること。
   同じドメインの中で、ID-JAG をアクセストークンに引き換えないためである（ID-JAG draft §9.3）。
5. 署名が、その IdP の JWKS で検証できること。
   ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ `alg` が一致する鍵を順に試し、鍵の `alg` がヘッダーの `alg` と違う鍵は使わない（core の ID トークンの検証と同じ規則）。
6. `aud` がこの OP の `issuer` と一致すること。
   文字列か、要素が一つの配列だけを許し、要素が二つ以上ならオーディエンスの注入として拒否する（ID-JAG draft §4.4.1 の MUST）。
7. `exp`、`iat`、`nbf`（あるとき）が、許容する時刻のずれ（`clockSkewToleranceSec`、既定は 60 秒）の範囲で妥当であること。
8. `jti` と `sub` が、空でない文字列であること。
9. `client_id` が、認証したクライアントと一致すること（ID-JAG draft §4.4.1 の MUST）。
   盗まれた ID-JAG を、別のクライアントが引き換えられないようにする。
10. `scope` があれば文字列で、`resource` があれば文字列か文字列の配列であること。
11. `act` があれば、`sub` を持つ正しい入れ子の形であること。

`iss` を信頼していないときと署名が正しくないときは、同じ固定の説明（{@link ASSERTION_UNTRUSTED_DESCRIPTION}）を返し、信頼する IdP のリストをレスポンスから探られないようにする。
それ以外の失敗の説明には、クライアントが手元のアサーションから自分で確かめられる内容だけを書く。

`jti` によるリプレイの拒否はしない。
ID-JAG draft §4.4.3 は、有効期間内に同じ ID-JAG を再び提示すること（リフレッシュトークンの代わり）を想定している。
再提示を許す代わりに、クライアント認証と `client_id` の一致で ID-JAG を使えるクライアントを限り、短い `exp` で使える期間を限る。

@throws {IdJagError} `invalid_grant`: 上のどれかを満たさないとき
@spec RFC 7521 §5.2
@spec ID-JAG draft §4.4.1
@spec ID-JAG draft §9.3

[^3]: `typ` が ID-JAG でなければ拒否し、ID トークンなど、ほかの JWT の流用（トークンの取り違え）を防ぐ（ID-JAG draft §4.4.1、RFC 8725 §3.11）。
[^4]: この OP 自身が発行した ID-JAG は、信頼する IdP のリストの設定にかかわらず拒否する（ID-JAG draft §9.3）。自分で引き換えると、SSO 用のアサーションを、同じドメインの中のアクセストークンに変える抜け道になる。
[^5]: 検証に使う鍵の候補を選ぶ。ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ `alg` が一致する鍵を候補にする（core の `validateIdTokenHint()` と同じ規則）。鍵の `alg` がヘッダーの `alg` と違う候補は、検証せずに飛ばす（RFC 7515 §4.1.1 の、鍵ごとに `alg` を固定する規則）。
[^6]: 鍵が見つからないときも、署名が壊れているときも、同じ説明で拒否し、信頼の設定を探られないようにする。
[^7]: `aud` がこの OP の `issuer` と一致することを確かめる（ID-JAG draft §4.4.1）。文字列か、要素が一つの配列だけを許す。
[^8]: `client_id` クレームが、リクエストで認証したクライアントと一致することを確かめる（ID-JAG draft §4.4.1 の MUST）。ID-JAG の発行を受けたクライアント以外が、その ID-JAG を引き換えられないようにする。
[^9]: `act`（ID-JAG draft §3.1 の OPTIONAL、RFC 8693 §4.1）があれば、形を検証してそのまま引き継ぐ。黙って捨てるとアクターの記録が消え、委譲がなりすましに見えてしまうので、形の分からない値は拒否する。

## resolveIdJagGrantScope

要求された `scope` を検証し、発行する `scope` を返す。

許可する上限は、ID-JAG の `scope` クレーム（IdP が許可した範囲）である。
ID-JAG draft §4.4.1 は、リソース側の認可サーバーが、それをさらに一部に絞ることを認めている。
`scope` が要求されていれば、要求された値がすべて上限の中にあるときだけその値（重複を除いたもの）を返し、上限にない値があれば `invalid_scope` の {@link IdJagError} を投げる。
要求されていなければ、上限をそのまま返す。

`offline_access` は、上限から常に取り除く。
`jwt-bearer` グラントではリフレッシュトークンを発行しない（ID-JAG draft §4.4.3 の SHOULD NOT。ID-JAG を再び提示することで代わりにする）ので、`scope` に残すと、同意していない長期のアクセスを示すことになるためである。

@throws {IdJagError} `invalid_scope`: 上限にない値を要求したとき
@spec ID-JAG draft §4.4.1
@spec ID-JAG draft §4.4.3

## processIdJagRedemptionRequest

引き換えのリクエストを検証し、発行に必要な値を返す。

設定の確認、クライアントの確認、パラメータの検証、アサーションの検証、`scope` の決定を、この順に行う。
返す値の `subject`、`idpIssuer`、`jti`、`authTime`、`acr`、`amr`、`actor` は ID-JAG から引き継ぎ、`requestedResources` には ID-JAG の `resource` クレームを配列にして入れる。
`expiresIn` には設定の値（`configuredExpiresIn`）をそのまま入れ、ID-JAG の残りの有効期間では短くしない。

トークンの発行、保存、レスポンスの組み立ては行わない。
呼び出し側が、返した値を core の発行の処理と組み合わせる。
この引き換えでは、ID トークンとリフレッシュトークンを発行しない。
`jwt-bearer` は OIDC の認証のフローではなく、リフレッシュトークンは ID-JAG draft §4.4.3 で発行しないよう推奨されている（SHOULD NOT）ためである。

@throws {IdJagError} どれかの検証に失敗したとき
@throws {RangeError} `configuredExpiresIn` が正の整数でないとき（設定の誤り）
@spec ID-JAG draft §4.4

[^10]: リクエストの検証では、クライアントが `jwt-bearer` を使えるかを最初に確かめる。使えないクライアントには、アサーションが有効であるかどうかも判定させず、推測する手がかりを与えない。

## optional

前後の空白を除いた値か、`undefined` を返す。

`value` が `undefined` のときと、前後の空白を除くと空文字列になるときは、`undefined`（指定なし）を返す。

## splitScope

`scope` の文字列を値の配列に分けて返す。

空白（タブや改行を含む）で区切り、空の要素を除き、重複は最初に現れた順で一つずつ残す。
`scope` が `undefined` なら、空の配列を返す。

## invalidAssertion

`invalid_grant` のエラーを作って返す。

`description` を説明（`error_description`）にした `invalid_grant` の {@link IdJagError} を作り、投げずに返す。
アサーションの不備は `invalid_grant` で返す（RFC 7521 §4.1）。

@spec RFC 7521 §4.1

## isValidActorChain

`act` クレームの形が正しければ true を返す。

値がオブジェクト（配列と `null` は除く）で、`sub` が空でない文字列であり、入れ子の `act` があればそれも同じ形であるとき、true を返す（RFC 8693 §4.1）。
入れ子は、一番外側が現在のアクター、一番内側が最も古いアクターになる連鎖を表す。

@spec RFC 8693 §4.1

## isIdJagTyp

`typ` が ID-JAG の値なら true を返す。

文字列を小文字にしてから、`oauth-id-jag+jwt` か `application/oauth-id-jag+jwt` と一致するかで判定し、文字列でない値には false を返す。
RFC 7515 §4.1.9 では、`typ` は大文字と小文字を区別せずに解釈し、`application/` の接頭辞は省略した形と同じに扱うためである。

@spec RFC 7515 §4.1.9

## parseBase64UrlJson

base64url の JSON を解析してオブジェクトを返す。

空文字列、英数字と `-`、`_` 以外の文字（パディングの `=` を含む）を含む値、JSON のオブジェクトとして解析できない値（配列や `null` など）には、例外を投げる。

## base64UrlToArrayBuffer

base64url の文字列を復号し、`ArrayBuffer` で返す。

パディングのない base64url を受け取り、空文字列には空の `ArrayBuffer` を返す。

@throws {Error} base64url で使わない文字（`+`、`/`、`=`、空白など）を含むとき
@throws {DOMException} `InvalidCharacterError`: 長さを 4 で割ると 1 余り、復号できないとき

## verifySignature

一つの JWK で署名を検証し、正しければ true を返す。

検証の方式は、読み込んだ鍵のアルゴリズムから決める。
RSA の鍵は RSASSA-PKCS1-v1_5 で、ECDSA の鍵は曲線に合うハッシュ（P-256 なら SHA-256、P-384 なら SHA-384、それ以外は SHA-512）で検証する（core の署名の検証と同じ規則）。

署名を復号できないとき、鍵を読み込めないとき、どちらの方式でもない鍵のとき、署名が一致しないときは、すべて false を返す。
呼び出し側は次の候補の鍵を試し、どの鍵でも検証できなければ固定の説明で拒否する。
