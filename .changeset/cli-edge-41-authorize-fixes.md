---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、認可エンドポイント（`/authorize`）の誤りを 2 つ直す。

- `prompt=none` と同意済みの SSO で認可コードやトークンを発行するステップが失敗すると、ほかのステップの失敗と同じく `authorizationErrorOutcome()`（`[respond-error]`）がそれを結果に変える。`processAuthorizationRequest()` が発行のステップの Promise を `await` せずに `try` の中から返していたので、その失敗は `catch` に届かず、パイプラインの外へ投げられていた。これまでは、フレームワークのエラー処理（Hono と Fastify の既定のエラー応答、Express では `next()` に渡したエラー）が 500 で応答していた。これからは、クライアントが `id_token_signed_response_alg` に登録した `alg` の ID トークンの署名鍵が無いとき、インプリシットフローとハイブリッドフローのリクエストに、`server_error` をフラグメントに入れたリダイレクトで応答する（`state` と `iss` を付ける）。ストアへの保存の失敗のようなそれ以外の失敗には、ほかのステップと同じく 500 の JSON（`{"error":"server_error"}`）で応答する。
- `POST /authorize` の `Content-Type` は、メディアタイプが `application/x-www-form-urlencoded` と一致するときだけ受け付ける。これまでは、その名前で始まるかだけを確かめていたので、`application/x-www-form-urlencodedx` のような別のメディアタイプや、2 つの `Content-Type` ヘッダーを並べた値も受け付けていた。これらには、ほかの誤った `Content-Type` と同じく、400 の JSON（`invalid_request`）で応答する。大文字と小文字の違い、前後の空白、`; charset=UTF-8` のようなパラメータは、ほかのエンドポイントと同じく今までどおり受け付ける。

Next.js の生成コードの `authorize/route.ts` は、もとからこの 2 点で正しく応答していた。共通のステップで動かすようになっても、応答は変わらない。
