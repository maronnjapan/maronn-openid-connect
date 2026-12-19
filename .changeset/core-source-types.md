---
---

リリースは要らない。core と experimental が出力する JavaScript は変わらない。

core の `crypto-utils.ts` と `signing-key.ts` が `node:crypto` の `webcrypto` から取っていた型を、同じ名前のグローバルの型（TypeScript の DOM の lib にある `JsonWebKey` など）に替えた。
core は DOM の型だけで型検査し、experimental の型検査にも DOM の型を足した。
変わるのは core の型宣言（`crypto-utils.d.ts`、`signing-key.d.ts`）だけである。
core は npm で配るのをやめ、生成するコードに含める（`docs/plan-generate-core.md`）。npm の core の利用者には得るものが無いので、この変更のために core を出さない。
