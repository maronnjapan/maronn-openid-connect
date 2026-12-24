## tokenTypeOf

トークンレスポンスの `token_type` を返す。

鍵に束縛したトークンには束縛の `tokenType`（DPoP なら `DPoP`）を、束縛していないトークンには `Bearer` を返す。

@spec RFC 6749 §5.1
@spec RFC 9449 §5

## accessTokenClaimsOf

アクセストークンのペイロードに加える確認のクレーム（`cnf`）を返す。

束縛していないトークンには、何も加えない空のオブジェクトを返す。
返した値は、署名する前のペイロードに展開する。

@spec RFC 7800 §3.1
@spec RFC 9449 §6.1

## accessTokenRecordOf

保存するアクセストークンのレコードに加える、束縛の確認（`cnf`）と `token_type` を返す。

不透明な文字列のトークンでも、イントロスペクションがこのレコードから `cnf` と `token_type` を返せるように（RFC 9449 §6.2）、また UserInfo エンドポイントのような保護されたリソースが `cnf` でトークンの提示の仕方と照らし合わせられるように、レコードに保存する。
束縛していないトークンには、空のオブジェクトを返す。

@spec RFC 9449 §6.2

## refreshTokenRecordOf

保存するリフレッシュトークンのレコードに加える、束縛の確認（`cnf`）を返す。

リフレッシュトークンを束縛するのは、束縛が `refreshTokenCnf` を持つときだけである（パブリッククライアントのリフレッシュトークン。RFC 9449 §5、RFC 8705 §4）。
それ以外には、空のオブジェクトを返す。

@spec RFC 9449 §5
@spec RFC 8705 §4

## confirmationOf

レコード（トランザクション、認可コード、保存したトークン）が持つ束縛の確認（`cnf`）を返す。

`cnf` がないか、JSON のオブジェクトでなければ `undefined` を返す。
レコードはストアから読んだ値で、機能や独自のコードが書いたものもあるので、型を信じずに形を確かめる。
認可リクエストを束縛した鍵（DPoP の `dpop_jkt`、RFC 9449 §10）を、トランザクションから認可コードへ引き継ぐのにも使う。

@spec RFC 7800 §3.1
@spec RFC 9449 §6.2
@spec RFC 9449 §10

## confirmationRecordOf

レコードの束縛の確認（`cnf`）を、別のレコードに展開できる形で返す。

認可トランザクションの `cnf`（DPoP の `dpop_jkt` の鍵。RFC 9449 §10）を、そこから発行する認可コードのレコードへ引き継ぐのに使う。
`cnf` のないレコードには、空のオブジェクトを返すので、展開しても何も加わらない。

@spec RFC 9449 §10

## withTokenBinding

有効なアクセストークンのイントロスペクションのレスポンスに、束縛の確認（`cnf`）と `token_type` を加えて返す。

保存したレコードに `cnf` があれば、`cnf` と `token_type` を加える（RFC 9449 §6.2）。
`cnf` が DPoP の確認のメソッド `jkt`（RFC 9449 §6.1）を持てば、`token_type` はレコードの `tokenType` によらず `DPoP` にする。RFC 9449 §6.2 は、DPoP で束縛したトークンに `token_type` を返すなら `DPoP` でなければならないとしているためである。
ほかの確認のメソッドでは、レコードの `tokenType` が文字列ならそれを、そうでなければレスポンスの `token_type` を返す。
有効でないトークンのレスポンスと、`cnf` のないレコードのレスポンスは、そのまま返す。
core の `IntrospectionResponse` は `token_type` に `Bearer` と `refresh_token` しか認めず、`cnf` も持たないので、結果は core の型にキャストして返す。呼び出し側の型には、加えた `cnf` も `DPoP` も現れない。

@spec RFC 9449 §6.2
@spec RFC 7662 §2.2
