---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

README のインストールのコマンドと JSDoc から、`@maronn-openid-connect/core` というパッケージの名前を消した。core は npm で配るのをやめ、CLI が生成するコードの `core/` に core のソースを写すためである。パッケージのコードは変わらない。
