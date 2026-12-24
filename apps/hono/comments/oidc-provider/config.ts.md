## createProviderConfig

既定値に上書きを重ねた OP の設定を返す。

このファイルの既定値、有効な機能の既定値、アプリが渡す `overrides` の順に重ね、後のものが前のものを上書きする。
本番の環境では、`overrides` の値を環境変数、KV、D1 など、プロジェクトが管理する設定から読むようにする。

[^1]: 三つを重ねた設定を `ProviderConfig` として返す。機能が宣言した項目の既定値は、その機能の `feature.ts` の `config` にあるので、重ねた結果はすべての項目がそろった `ProviderConfig` になる。
