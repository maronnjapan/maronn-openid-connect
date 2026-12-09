# Workload Authorization Grant（draft-02）の認可サーバーの役割を足す

実験的な機能 `wag-draft-02` を足す。
トークンエンドポイントが `jwt-bearer` グラントで、登録した Workload Identity Provider が署名したアサーション（`typ: oauth-wag+jwt`）を、その Agent のアクセストークンに引き換える（draft-carleton-workload-authz-grant-02）。

従っているのは IETF の個人ドラフトの第 2 版である。
版を取り違えないよう、feature-id、関数、型、設定の名前はすべて `wag-draft-02`（`WagDraft02`）で始める。
ドラフトが改版されたら、この機能を書き換えず、別の名前の機能として足す。

機能は既定で無効で、有効にしても、登録（`wagDraft02Config.registrations`）が空のあいだは、どのアサーションも拒否する。
決めたことと理由は、対応の台帳の `wag-draft-02` にある。

## token <!-- hono:oidc-provider/endpoints/token/pipeline.ts#token -->

`(feature: wag-draft-02)` のブロックを二つ足した。

- `[dispatch-wag-draft-02]` は、`[parse-request]` の直後、クライアントの認証より前にある。WAG のトークンリクエストにはクライアント認証が要らず、Agent ごとのクライアントの登録を求めてはならない（draft-02 §5）。認証の後ろにしか置かないと、クライアントを示さないリクエストが、WAG のブロックに届く前に `invalid_client` で拒否される。
- `[dispatch-authenticated-wag-draft-02]` は、`[authenticate-client]` のすぐ後にある。クライアントの資格情報を送った WAG のリクエストは、前のブロックが応答せず、`[authenticate-client]` が資格情報を検証してから、このブロックが引き換える（RFC 7523 §3.1 の MUST）。

前のブロックがクライアントの認証の関数を自分で呼ぶ形にはしなかった。
クライアントの認証は `[authenticate-client]` のブロックだけが行う。失敗（401 の `invalid_client`）がどのブロックから出るかが、パイプラインを読むだけで分かる。

どちらのブロックも `undefined` を返したリクエスト（ほかのグラントタイプと、`id-jag` へ渡す `jwt-bearer`）は、これまでと同じ順で進む。

テストを変えない理由: 地図が `token()` に結び付けるテストは、トークンエンドポイントへリクエストを送る E2E と機能ファイルのシナリオで、どれも WAG のリクエストを送らず、期待は変わらない（E2E と BDD のシナリオを足さない理由は、台帳の `wag-draft-02` の計画にある）。足した二つのブロックは、`pipeline.test.ts` に足した WAG のテストが、資格情報のないリクエスト、資格情報が正しいリクエスト、正しくないリクエストで確かめる。

## token <!-- nextjs:app/token/route.ts#token -->

Hono の `token` と同じ二つのブロックを、同じ位置に置いた。

テストを変えない理由: 地図が `token()` に結び付けるテストは、トークンエンドポイントへリクエストを送る E2E と機能ファイルのシナリオで、どれも WAG のリクエストを送らず、期待は変わらない。足した二つのブロックは、新しく足した `apps/nextjs/src/app/token/route.test.ts` が、資格情報のないリクエスト、資格情報が正しいリクエスト、正しくないリクエストで確かめる。

## redeemWagDraft02 <!-- hono:oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.ts#redeemWagDraft02 -->

クライアントの認証より前に、クライアントの資格情報を送らないリクエストの WAG を引き換えるステップである。
`jwt-bearer` のリクエストが資格情報を送っていれば（`presentsClientCredentials()`）、`undefined` を返してクライアントの認証へ進める。
送っていなければ、`redeemPresentedWagDraft02()` を呼ぶ。`client_id` は読まず、登録のない値でも拒否しない。

## redeemWagDraft02 <!-- nextjs:app/_oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.ts#redeemWagDraft02 -->

Hono の `redeemWagDraft02` と同じ内容である（import の拡張子だけが違う）。

## presentsClientCredentials <!-- hono:oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.ts#presentsClientCredentials -->

リクエストを、クライアントの認証より前に引き換えるか、認証へ進めるかを決める。
資格情報は `Authorization: Basic`、`client_secret`、`client_assertion` のどれかである。
`client_id` だけでは資格情報とみなさない。draft-02 §5 が `client_id` に意味を持たせていないので、`client_id` を送っただけの Agent を、未登録のクライアントとして拒否しないためである。

テストを変えない理由: ファイルの中だけの関数で、名指すテストはない。`redeemWagDraft02()` のテスト（`dispatch-wag-draft-02.test.ts` の Client authentication）が、`Authorization: Basic`、`client_secret`、`client_assertion` のそれぞれを送ったリクエストと、`client_id` だけのリクエストで確かめる。

## presentsClientCredentials <!-- nextjs:app/_oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.ts#presentsClientCredentials -->

Hono の `presentsClientCredentials` と同じ内容である。

テストを変えない理由: Hono のツリーの同じ内容のファイルのテストが確かめる。Next.js では、`route.test.ts` が、資格情報を送ったリクエストと送らないリクエストを `POST /token` で確かめる。

## redeemAuthenticatedWagDraft02 <!-- hono:oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.ts#redeemAuthenticatedWagDraft02 -->

クライアントの認証を通ったリクエストの WAG を引き換えるステップである。
`jwt-bearer` のリクエストなら `redeemPresentedWagDraft02()` を呼び、ほかのグラントタイプには `undefined` を返す。

- **認証したクライアントを読まない。** アクセストークンが表すのは Agent で、認証したクライアントではない（draft-02 §4、§5）。
- **`[validate-grant-type]` より前にある。** クライアントが登録したグラントタイプに `jwt-bearer` がなくても引き換える。Agent ごとのクライアントの登録を求めてはならないからである（draft-02 §5 の MUST NOT）。
- **`[verify-dpop-proof]` より前にある。** DPoP proof を検証せず、トークンは `Bearer` である。`dpop` の機能があるときは、`DPoP` ヘッダーを送ったリクエストは、ここに届く前に `[require-dpop-nonce]` を通る。

## redeemAuthenticatedWagDraft02 <!-- nextjs:app/_oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.ts#redeemAuthenticatedWagDraft02 -->

Hono の `redeemAuthenticatedWagDraft02` と同じ内容である。

## redeemPresentedWagDraft02 <!-- hono:oidc-provider/features/wag-draft-02/redemption.ts#redeemPresentedWagDraft02 -->

WAG の引き換えの全体を持つ関数である。二つのステップが、同じこの関数を呼ぶ。
気をつける点は次のとおり。

- **`typ` で振り分ける。** `jwt-bearer` グラントは `id-jag` も使う。署名を確かめる前にヘッダーの `typ` を読み（`readWagDraft02Request()`）、`oauth-wag+jwt` でなければ、`jwt-bearer` を受けるほかの機能が有効なときだけ `undefined` を返して渡す。ほかの機能がなければ、ここで `invalid_grant` にする（draft-02 §6.1 の MUST）。ここで読む `typ` は振り分けにだけ使い、信頼の判断には使わない。
- **クライアントを認証しない。** `client_id` も、認証したクライアントも読まない。クライアントの資格情報の検証は、この関数の外（`[authenticate-client]` のブロック）にある。
- **検証の順。** 登録の一致、署名、クレーム、方針、`resource`、`scope` の順である。一致した登録の鍵でだけ署名を確かめ、署名を確かめるまで、クレームを方針へ渡さない。
- **`sub` と `client_id` は `<登録の id>:<sub>`。** Agent を「登録と `sub` の組」で表す（draft-02 §4 の MUST）。別の Workload Identity Provider が同じ `sub` を使っても、同じ Agent にならない。
- **`aud` は `resource` だけ。** UserInfo エンドポイントは入れない。Agent のアクセストークンは、ユーザーのクレームを読むためのものではない。
- **リフレッシュトークンと ID トークンを発行しない**（draft-02 §5 の MUST NOT）。関数は `respondToken()` へ自分で本文を渡し、ほかのグラントが使う `[build-token-response]` を通らない。
- **`jti` を覚えない。** 同じアサーションは、有効期間のあいだ何度でも提示できる。draft-02 §9 は再提示の拒否を求めておらず、アクセストークンの有効期間をアサーションに合わせることで、提示できる時間を区切る。
- **`dpop` の機能があっても、鍵に束縛しない。** `token_type` は `Bearer` である。

`WagDraft02Error` は 400 の `TokenEndpointError` に直す。
登録の一覧の誤りと、鍵を取得できない失敗は `Error` のまま投げ、500 の `server_error` になる。この OP の側の問題で、提示した側が直せないからである。

## redeemPresentedWagDraft02 <!-- nextjs:app/_oidc-provider/features/wag-draft-02/redemption.ts#redeemPresentedWagDraft02 -->

Hono の `redeemPresentedWagDraft02` と同じ内容である（import の拡張子だけが違う）。

## readWagDraft02Request <!-- hono:oidc-provider/features/wag-draft-02/redemption.ts#readWagDraft02Request -->

リクエストを読む段と、ほかの機能へ渡すかどうかの判断を、引き換えの本体から分けた。
WAG として読めない `jwt-bearer` のリクエストは、`jwt-bearer` を受けるほかの機能（`id-jag`）が有効なときだけ `undefined` を返して渡し、なければ読めなかった理由のエラーを投げる。
`id-jag` を有効にした OP では、`typ` が `oauth-wag+jwt` でないアサーションのエラーは `id-jag` の文言になる。

テストを変えない理由: ファイルの中だけの関数で、名指すテストはない。`redeemPresentedWagDraft02()` のテスト（`redemption.test.ts` の Routing）が、ほかの機能へ渡す場合と、渡す先がなく拒否する場合を確かめる。

## readWagDraft02Request <!-- nextjs:app/_oidc-provider/features/wag-draft-02/redemption.ts#readWagDraft02Request -->

Hono の `readWagDraft02Request` と同じ内容である。

テストを変えない理由: Hono のツリーの同じ内容のファイルのテストが確かめる。Next.js では、`route.test.ts` が、`typ` が `oauth-id-jag+jwt` のアサーションを `id-jag` へ渡すことを `POST /token` で確かめる。

## resolveWagDraft02IssuerKeys <!-- hono:oidc-provider/features/wag-draft-02/config.ts#resolveWagDraft02IssuerKeys -->

署名を確かめる鍵を、一致した登録からだけ決める。
アサーションのヘッダーやクレームからは、鍵も、鍵の場所も決めない（draft-02 §6.1 の MUST）。
取りに行く URL は設定の `jwksUri` だけなので、リクエストの値で外向きの通信先が変わることはない。

取得した JWK Set は URL ごとに 300 秒使い回す。
Workload Identity Provider が鍵を入れ替えてから、最長でその時間、新しい鍵のアサーションを `invalid_grant` で拒否する。

## resolveWagDraft02IssuerKeys <!-- nextjs:app/_oidc-provider/features/wag-draft-02/config.ts#resolveWagDraft02IssuerKeys -->

Hono の `resolveWagDraft02IssuerKeys` と同じ内容である。

テストを変えない理由: Hono のツリーの同じ内容のファイルのテスト（`config.test.ts`）が、`jwks` と `jwksUri` のそれぞれ、キャッシュ、取得の失敗を確かめる。Next.js のツリーには、同じ内容のテストを重ねて置かない。Next.js では、`route.test.ts` の WAG のテストが、登録の `jwks` で署名を確かめる経路を通る。

## parseWagDraft02Params, decodeWagDraft02Assertion, isWagDraft02Typ

リクエストとアサーションを読む段である。
`decodeWagDraft02Assertion` は署名を確かめない。返す値は、どの機能が処理するかと、どの登録に一致するかを決めるためにだけ使う。
`typ` は RFC 7515 §4.1.9 の決まりで比べる（大文字と小文字を区別せず、`application/` を付けた形も同じとみなす）。

テストを変えない理由: `isWagDraft02Typ()` はファイルの中だけの関数で、名指すテストはない。`decodeWagDraft02Assertion()` のテストが、`typ` がほかの値のアサーション、`typ` のないアサーション、大文字と `application/` を付けた形の `typ` で確かめる。ほかの二つの関数には、それぞれのテストを足した。

## validateWagDraft02Registrations, matchWagDraft02Registration, isIssuerIdentifier

登録の一覧を検査する関数と、アサーションに一致する登録を探す関数を分けた。
一つのアサーションが二つ以上の登録に一致してはならない（draft-02 §6.1 の MUST）ので、そうなりうる一覧（同じ issuer で、テナントのクレームが違う、または値が重なる登録）を、一致を探す前に落とす。
`iss` は文字列として比べ、正規化しない（draft-02 §6.1）。
一致する登録がないときの `error_description` は、登録の有無のほかを明かさない固定の文である。

テストを変えない理由: `isIssuerIdentifier()` はファイルの中だけの関数で、名指すテストはない。`validateWagDraft02Registrations()` のテストが、`https` でない issuer、クエリやフラグメントを持つ issuer、`allowInsecureIssuers` のときの `http` の issuer で確かめる。ほかの二つの関数には、それぞれのテストを足した。

## verifyWagDraft02Signature, verifyWithJwk

渡された JWK Set の鍵でだけ署名を確かめる。
`alg` が `none` のアサーションと、ヘッダーに鍵や鍵の場所（`jwk`、`jku`、`x5c`、`x5u`）を持つアサーションは、鍵を試す前に拒否する。
鍵の取り込みは core の `importJwkForJwsVerification()` に任せ、ヘッダーの `alg` で使ってよい鍵だけを使う。

テストを変えない理由: `verifyWithJwk()` はファイルの中だけの関数で、名指すテストはない。`verifyWagDraft02Signature()` のテストが、登録の鍵で署名したアサーション、`kid` のないアサーション（登録の鍵を順に試す）、登録のない鍵で署名したアサーション、署名の後でクレームを変えたアサーションで確かめる。`verifyWagDraft02Signature()` には、テストを足した。

## validateWagDraft02Claims

必須のクレーム、`aud`、時刻を確かめる。
`aud` は、渡された値（issuer identifier と、受け付けるならトークンエンドポイントの URL）のどれかと一致する一つの値だけを受け付ける。要素が二つ以上の配列は、自分の値を含んでいても拒否する（draft-02 §5.1 の「single value」）。
時刻のずれは 60 秒まで許す。

## omitWagDraft02Nickname

方針（`permissions`）へ渡す前に `nickname` を取り除く。
`nickname` を認可の判断に使ってはならない（draft-02 §10 の MUST NOT）ので、方針を書く人が誤って読めない形にした。

## resolveWagDraft02Resource

`resource` がないリクエストを `invalid_target` で拒否する。
draft-02 §5 は `resource` を RECOMMENDED とし、ないリクエストを拒否してよいとしている。
アクセストークンの `aud` を一つのリソースに絞るために、拒否するほうを選んだ（台帳の `wag-draft-02/request-without-resource`）。

## resolveWagDraft02Scope, splitScope

求められたスコープのすべてを方針が許可していなければ `invalid_scope` で拒否し、許可した分だけに絞って発行することはしない（台帳の `wag-draft-02/scope-not-permitted`）。
Agent が、求めたより狭いアクセストークンを気付かずに使うことを避ける。

テストを変えない理由: `splitScope()` はファイルの中だけの関数で、名指すテストはない。`resolveWagDraft02Scope()` のテストが、空白で区切ったスコープ、スコープのないリクエストとアサーションで確かめる。`resolveWagDraft02Scope()` には、テストを足した。

## resolveWagDraft02ExpiresIn

アクセストークンが、アサーションを受け付けられる時刻（`exp` に時計のずれの 60 秒を足した時刻）より後まで有効にならないようにする（draft-02 §5 の SHOULD NOT）。
1 秒を下回るときは 1 秒にする。`expires_in` が 0 以下のトークンレスポンスを返さないためである。

## wagDraft02AgentSubject

Agent を表す値を `<登録の id>:<sub>` にする。
登録の `id` には `:` を使えない（`validateWagDraft02Registrations` が確かめる）ので、`id` と `sub` の境目は最初の `:` で一つに決まる。

## optional, parseBase64UrlJson, base64UrlToBytes, invalidAssertion

読み取りの小さな補助である。
`@maronn-openid-connect/experimental` の機能は互いにコードを共有しない決まりなので、`id-jag` の同じ役目の関数を使わず、この機能の中に持つ。

テストを変えない理由: どれもファイルの中だけの関数で、名指すテストはない。`parseWagDraft02Params()` のテストが `optional()` を、`decodeWagDraft02Assertion()` のテストが `parseBase64UrlJson()` と `base64UrlToBytes()` を、アサーションを拒否するそれぞれのテストが `invalidAssertion()` の組み立てる `invalid_grant` と文言を確かめる。
