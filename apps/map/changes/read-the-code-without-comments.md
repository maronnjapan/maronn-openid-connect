# コードの関係をコメントなしでたどる

地図と CLI は、`pipeline.ts` の見出しのコメント（`// [step-id] ラベル — 仕様`）からステップの範囲を読み、保存先などの呼び出しは `step({...})` の `calls` に手で書いた名前から読んでいた。
コメントや手書きの一覧は、コードと食い違っても気づけない。
この PR で、関数の呼び出し、保存先などの実装、ステップの範囲を、TypeScript のコンパイラーで調べるようにし、見出しと手書きの `calls` を消した。
調べた関係は、CLI の `explain`、地図、検索用の `chunks.jsonl` が使う。

ステップの範囲は、ステップの関数を呼ぶ文から、次のステップの関数を呼ぶ文の手前までである。
ステップの関数を呼ぶ前に値だけを準備する文が 3 種類（`promptValues`、`issuer`、`issuedAt`）あり、その文がどのステップのものかはコードから決まらない。
下の関数は、この値を、使う関数の中で用意するように直したものである。
OP の応答と、保存する値は変えていない。

## processAuthorizationRequest <!-- hono:oidc-provider/endpoints/authorize/pipeline.ts#processAuthorizationRequest -->

`promptValues` は、ステップの関数を呼ぶ前に値だけを準備する文だった。
この文があると、どのステップの範囲に入れるかがコードから決まらないので、使うステップの中で `transaction.prompt` から作るようにした。
`issuer` は `try` の先頭で決まり、最初のステップより前にあるので、変えていない。

テストを変えない理由: `prompt` ごとの応答は変えていない。`prompt=none`、`prompt=login`、`prompt=consent` のリクエストを送る既存のテストが、同じ期待で通る。

## completePromptNoneRequest <!-- hono:oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

`prompt` に `none` があるかを、引数の `promptValues` でなく `transaction.prompt` から決める。
前の `processAuthorizationRequest` も同じ式で同じ値から作っていたので、判定は変わらない。

## reuseExistingSession <!-- hono:oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

`prompt` に `login`、`consent`、`select_account` があるかを、引数でなく `transaction.prompt` から決める。
判定は変わらない。

## rejectCombinedPromptNone <!-- hono:oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone -->

`none` と、ほかの値の組み合わせを、引数でなく `transaction.prompt` から決める。
判定は変わらない。
ほかのステップへ値を渡さなくなったので、`produces` も空にした。
値を受け取る関係が無くなると、`--flow` でこの検査を `prompt=none` に応答するステップの後ろへ動かせてしまう。
OIDC Core 1.0 §3.1.2.1 は、ほかの値と併用された `none` をエラーにするので、検査を先に実行する順序を `before` に書いた。

## submitConsent <!-- hono:oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

`issuer` も、ステップの関数を呼ぶ前に値だけを準備する文だった。
使う関数が `deps.config.issuer` を読むようにして、この文を無くした。

テストを変えない理由: 応答に入る `iss` は変えていない。同意と拒否のリダイレクトを確かめる既存のテストが、同じ期待で通る。

## buildApprovedConsentRedirect <!-- hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildApprovedConsentRedirect -->

`issuer` を引数で受け取らない。
渡す先の `buildConsentRedirect` が `deps.config.issuer` を読む。

## buildConsentRedirect <!-- hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

認可レスポンスの `iss`（RFC 9207）を、引数でなく `deps.config.issuer` から取る。
呼び出し元の `submitConsent` も同じ値を渡していたので、`iss` は変わらない。

## denyAuthorizationRequest <!-- hono:oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest -->

`issuer` を引数で受け取らない。
`access_denied` のリダイレクトの `iss` は、`buildConsentRedirect` が付ける。

## token <!-- hono:oidc-provider/endpoints/token/pipeline.ts#token -->

`issuedAt` も、`issueAccessToken` を呼ぶ前に値だけを準備する文だった。
`issueAccessToken` が決めて返す値を、ID Token の発行、アクセストークンの保存、リフレッシュトークンの発行に渡す。
1 回のリクエストで発行するトークンの発行時刻は、これまでどおり 1 つにそろう。

テストを変えない理由: レスポンスも、保存するレコードも変えていない。`/token` へリクエストを送る既存のテストが、同じ期待で通る。

## issueAccessToken <!-- hono:oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken -->

発行時刻を自分で決めて、トークンと一緒に返す。
時刻を決めるのは、これまでの `token` と同じ、発行の直前である。

## issueHybridConsentResponse <!-- hono:oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

`issuer` を引数で受け取らず、`deps.config.issuer` を読む。

テストを変えない理由: fragment の `iss` は変えていない。テストの入力から `issuer` を外しただけで、既存のテストが同じ期待で通る。

## issueImplicitConsentResponse <!-- hono:oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

`issuer` を引数で受け取らず、`deps.config.issuer` を読む。

テストを変えない理由: fragment の `iss` は変えていない。テストの入力から `issuer` を外しただけで、既存のテストが同じ期待で通る。

## processAuthorizationRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/pipeline.ts#processAuthorizationRequest -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## completePromptNoneRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## reuseExistingSession <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## rejectCombinedPromptNone <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## submitConsent <!-- nextjs:app/_oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## buildApprovedConsentRedirect <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildApprovedConsentRedirect -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## buildConsentRedirect <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## denyAuthorizationRequest <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## token <!-- nextjs:app/_oidc-provider/endpoints/token/pipeline.ts#token -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## issueAccessToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## issueHybridConsentResponse <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。

## issueImplicitConsentResponse <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

Hono の同じ関数と同じ理由で、同じように変えた。

テストを変えない理由: Next.js のファイルは Hono の同じパスのファイルと同じ内容で、`pnpm run lint` が確かめる。引数の変更に合わせたテストは、Hono の側にある。
