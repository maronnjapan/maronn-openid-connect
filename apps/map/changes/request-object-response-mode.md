# リクエストオブジェクトの response_mode を使う

リクエストオブジェクト（`request`、`request_uri`）の中の `response_mode` で認可レスポンスを返すようにする。
OIDC Core 1.0 §6.3.3 は、リクエストオブジェクトとクエリのパラメータを合わせ、両方にあるパラメータにはリクエストオブジェクトの値を使うと定めている。
これまでの OP は `response_mode` だけをクエリから読んでいたので、`response_mode=form_post` をリクエストオブジェクトの中にだけ置く OIDF Conformance Suite の Form Post OP のプランで、Request Object の2つの module が FAILED になっていた。

ケースごとの判断は、対応の台帳の `authorize/` に記録した。
仕様が決める `response-mode-in-request-object` は、人の確認がまだである。
JARM の `query.jwt` もリクエストオブジェクトから使うこと（`jarm-response-mode-in-request-object`）と、検証できないリクエストオブジェクトのエラーをこれまでどおり OP で返すこと（`unverifiable-request-object`）は、会話で案 A に合意した。

## mergeRequestObjectParams <!-- core:authorization-request.ts#mergeRequestObjectParams -->

上書きするパラメータに `response_mode` を足した。
レスポンスモードを決める機能（`form_post`、`implicit-flow` のフラグメント、JARM）は、どれも上書きしたパラメータ（`effectiveParams`）を読むので、ここに足すだけで三つとも §6.3.3 に従う。
機能ごとにリクエストオブジェクトのクレームを読む形（`dpop` が `dpop_jkt` を読む形）は採らなかった。
`response_mode` は OIDC Core 自身のパラメータで、三つの機能が読み、`scope` や `prompt` と同じ規則が当たるからである。
`dpop_jkt` は一つの機能だけが読む拡張のパラメータなので、その機能の中で読んでいる。

上書きするパラメータの一覧は、モジュールの最上位の定数（`REQUEST_OBJECT_OVERRIDE_KEYS`）からこの関数の中へ移した。
一覧を読むのはこの関数だけである。
最上位の定数のままでは、一覧の変更が地図の「関数の外の変更」になり、この関数は「JSDoc だけ変えた」と表示されて、届く先も変更メモも求められなかった。

気をつけること:
- PR #140（`form_post` の追加）は、クエリかリクエストオブジェクトの値で判定する意図で `resolveFormPostResponseContext()` を書いたが、この一覧に `response_mode` が無く、実現していなかった。PR #168 は、そのときの振る舞い（リクエストオブジェクトの値を使わない）を JSDoc に書き写していた。
- リクエストオブジェクトを検証した後に見つけたエラー（`prompt=none` の `login_required`、`response_type` か `client_id` がクエリと違うときの `invalid_request` など）も、リクエストオブジェクトの `response_mode` で返る。返し先は前からリクエストオブジェクトの `redirect_uri` だった。
- 検証できないリクエストオブジェクトは、これまでどおり `invalid_request_object` などを OP で返し、どのレスポンスモードも使わない。

## resolveFormPostResponseContext, resolveJarmResponseContext, resolveFragmentResponseContext <!-- hono:oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode.ts#resolveFormPostResponseContext hono:oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts#resolveJarmResponseContext hono:oidc-provider/features/implicit-flow/steps/resolve-fragment-response-mode.ts#resolveFragmentResponseContext nextjs:app/_oidc-provider/features/form-post-response-mode/authorize.ts#resolveFormPostResponseContext nextjs:app/_oidc-provider/features/jarm/authorize.ts#resolveJarmResponseContext nextjs:app/_oidc-provider/features/implicit-flow/authorize.ts#resolveFragmentResponseContext -->

JSDoc の「リクエストオブジェクトの `response_mode` は判定に使われない」を、受け取るパラメータにリクエストオブジェクトの値が入る（OIDC Core 1.0 §6.3.3）という説明に直した。
コードは変えていない。
受け取るパラメータが変わったことは、Hono の `processAuthorizationRequest()` と Next.js の `GET /authorize` のテスト（`response_mode in the Request Object`）で確かめている。
