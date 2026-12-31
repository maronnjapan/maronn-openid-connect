# Essential な acr 要求を満たせないトークンリクエストを断る

OIDC Core 1.0 §5.5.1.1 は、`claims` パラメータの `acr` が Essential Claim として要求されたら、要求値のいずれかに一致する `acr` を返すことを求め、満たせないときは認証の失敗として扱うことを求める（MUST）。これまでは `essential` フラグがどこからも読まれておらず、`acrResolver` が要求外の値を返しても ID トークンがそのまま発行されていた。`tasks/done/p1-essential-acr-claim-unmet-issuance-guard.md` の方針 A（トークンエンドポイントでの一致検証）を入れる。

## extractEssentialAcrRequest <!-- core:token-response.ts#extractEssentialAcrRequest -->

新しい関数。`claims.id_token.acr` から Essential な要求値を取り出す。§5.5.1.1 が「a `value` or `values` parameter」と言うので、`values`（配列）だけでなく `value`（単数）も要求値として読む。`essential: true` でない要求は Voluntary なので `null` を返し、強制の対象にしない。

## requireEssentialAcrSatisfied <!-- core:token-response.ts#requireEssentialAcrSatisfied -->

新しい関数。決まった `acr` が Essential な要求値のどれとも一致しないとき、`invalid_grant` の `TokenError` を投げる。`resolveAcrAmr` の中に入れず別の関数にしたのは、`resolveAcrAmr` が implicit / hybrid フローからも呼ばれ、そこでは `TokenError` ではなく認可エンドポイントのエラーが要るからである。認可エンドポイント側での判定（`unmet_authentication_requirements` の redirect）は `study-material/done/claims-essential-acr-unmet-authentication-failure.md` の方針 B として検討に残す。

`error_description` は固定の文字列にして、要求値を反映しない（`study-material/done/error-description-input-reflection-and-length-bound.md` の方針）。

## resolveTokenAcrAmr <!-- hono:oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr -->

`authorization_code` グラントの両方の経路（`acrResolver` がある経路と、要求値を信じる経路）の後に `requireEssentialAcrSatisfied` を呼ぶ。`refresh_token` グラントは §12.1 で最初の認証の値を引き継ぐだけなので、検査しない。ステップの `spec` に §5.5.1.1 を足した。

## resolveTokenAcrAmr（Next.js） <!-- nextjs:app/_oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`endpoints/token/steps/resolve-acr-amr.test.ts`）と、トークンエンドポイントの契約テスト（`endpoints/token/pipeline.test.ts`）が確かめている。
