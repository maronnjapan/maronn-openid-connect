## computeSessionState

`session_state` を返す。

値は、`client_id`、オリジン、OP のブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 を 16 進数で表し、`.` とソルトを続けたものである。
Session Management 1.0 §2 は、Client ID、オリジン、OP のユーザーエージェントの状態をソルト付きで暗号学的にハッシュすることを示し、§3.2 はその計算の例を示している。
値は空白を含んではならない（§2 の MUST NOT）ので、ソルトに空白があれば `TypeError` を投げる。

@spec OIDC Session Management 1.0 §2
@spec OIDC Session Management 1.0 §3.2

## originOf

URI のオリジン（RFC 6454 §4）を返す。

`https://rp.example:8443/cb?x=1` なら `https://rp.example:8443` を返し、既定のポートは省く。
Session Management 1.0 §2 は、`session_state` のオリジンに、認可の応答のオリジンを RFC 6454 §4 の方法で使えるとしている。
解析できない URI や、`http` と `https` 以外のスキームでは `null` を返す。

@spec OIDC Session Management 1.0 §2
