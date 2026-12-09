---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

core 0.13.0（`SessionResolver` と `resolvePromptNoneSession()` の型引数）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.13.0 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を core と同時に公開する。
