---
"@maronn-openid-connect/core": patch
---

クライアントアサーション（private_key_jwt）の `exp`、`iat`、`nbf` に許す時計のずれの既定値（`DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS`）を 60 秒から 30 秒に下げた。
FAPI 2.0 Security Profile §5.3.2.1 は 60 秒より先の `iat` と `nbf` を拒否するよう求めており、60 秒ちょうどでは通信の遅れと時計のずれで、60 秒より少し先のアサーションを受け付けることがあった。
時計が 30 秒より大きくずれたクライアントのアサーションは拒否されるようになる。
`validateClientAssertionClaims` の `policy.leewaySeconds` を渡していれば、その値がこれまでどおり使われる。
