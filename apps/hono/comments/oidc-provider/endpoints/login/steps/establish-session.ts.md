## establishBrowserSession

OP のセッションを保存し、その ID と認証時刻を返す。

セッション ID は 32 バイトの乱数を base64url で表した文字列で、認証時刻は現在時刻を秒で表した値（エポック秒）である。
このセッションは認可リクエストをまたいで残り、後の認可リクエストでは、このセッションをもとに SSO、`prompt=none`、`max_age` を処理する。
セッションの Cookie は、このステップではなく、後の `hand-off-to-consent` のステップが結果に付ける。

@spec OIDC Core 1.0 §3.1.2.3
