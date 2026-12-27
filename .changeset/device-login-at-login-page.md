---
'@maronn-openid-connect/experimental': patch
---

デバイス認可グラント（`device-authorization-grant`）から、ログインの失敗を数える処理を消した。生成する OP が、`/device` のログインにも `/login` を使うようになったためである。

- `recordDeviceLoginFailure()` と、`DeviceAuthorizationRecord` の `loginAttempts` は無くなった。以前の CLI で生成した `/device` のコードはこの関数を import しているので、CLI も新しくして生成し直す。
- `approveDeviceAuthorization()` に、承認した人のログインで使った方式を `amr` で渡せるようにした。値は `processDeviceCodeGrant()` の結果の `amr` で受け取れる。
