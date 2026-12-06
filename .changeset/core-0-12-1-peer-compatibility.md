---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

core 0.12.1（リクエストオブジェクトの `response_mode` を使う修正）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.12.1 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を同時に公開する。
