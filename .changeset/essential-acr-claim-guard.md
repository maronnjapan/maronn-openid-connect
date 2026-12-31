---
'@maronn-openid-connect/cli': patch
---

Essential な `acr` の要求を満たせないトークンリクエストを、`invalid_grant` で断るようにした。

OIDC Core 1.0 §5.5.1.1 は、`claims` パラメータで `acr` が `essential: true` と要求されたら、要求値のいずれかに一致する `acr` を返すことを求め、満たせないときは認証の失敗として扱うことを求める（MUST）。これまでの生成コードは、`acrResolver` が要求外の値を返しても、`acr` を返さなくても、ID トークンをそのまま発行していた。

- `/token` の `resolve-acr-amr` ステップが、`authorization_code` グラントで決めた `acr` を Essential な要求値と突き合わせ、満たせないときは `invalid_grant` を返す。
- `claims.id_token.acr` の `value`（単数）も要求値として読む。
- `acr_values` パラメータだけの要求は Voluntary のままで、エラーにしない（OIDC Core 1.0 §3.1.2.1）。`refresh_token` グラントは、これまでどおり最初の認証の値を引き継ぐ。

`claims.id_token.acr` を `essential: true` で使う OP は、`acrResolver` が要求値のいずれかを返すように直す。返せないときにトークンを発行しないことが、この変更の目的である。
