---
'@maronn-openid-connect/cli': minor
---

ステップの説明（`step({...})`）から、手で書いた `calls` を消す。ステップが依存から呼ぶ resolver や store のメソッド（`deps.consentResolver.recordConsent()` など）は型の付いた呼び出しになり、地図がソースからたどれるためである。

- 生成コードの `endpoints/step.ts` で、`StepMeta` から `calls` が無くなり、`step()` は `StepMeta` に無い項目を型検査で落とす。生成した後のコードでステップの説明に `calls` などの項目を書き足していたら、消す。
- `graph --format json` が書くフロー文書と `explain --format json` の地図から、ステップの `dynamicCalls` が無くなる。`explain` も、ステップの呼び出しに `(dynamic)` を付けた resolver や store のメソッドを並べなくなる。`dynamicCalls` を含むフロー文書も、今までどおり `--flow` に渡せる。
