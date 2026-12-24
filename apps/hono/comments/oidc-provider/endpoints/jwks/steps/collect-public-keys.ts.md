## collectPublishedKeys

登録したすべての署名鍵を集めて返す。

用途ごとの鍵の集合（OP の依存の `signingKeys`、`idTokenSigningKeys`、`userinfoSigningKeys`）を、この順につないで返す。

入れ替えで使わなくなった鍵も含めてすべて公開するので、その鍵で署名したトークンは、有効期限が切れるまで検証できる。
