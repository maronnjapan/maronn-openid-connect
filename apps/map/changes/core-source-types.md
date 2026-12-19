# core の Web Crypto の型を、グローバルの型から取る

core のソースを生成するコードに写しても、利用者の `tsconfig.json` で型検査が通るようにする（台帳の対応 `generate-core` の PR 1）。
`node:crypto` の `webcrypto` から取っていた型を、同じ名前のグローバルの型（TypeScript の DOM の lib にある `JsonWebKey`、`EcKeyAlgorithm` など）に替えた。
Node の型を入れていない利用者（Cloudflare Workers など）の `tsconfig.json` では、`node:crypto` を解決できず、型検査が落ちるためである。

## sign, verify, getJwaAlgorithm, extractAlgorithmParams, extractAlgorithmParamsFromJwk, resolveJwkSigningAlg, importJwkForJwsVerification, importKeyFromJwk, importPrivateKeyFromJwk, importPublicKeyFromJwk

引数、戻り値、変数の型と、型の表明（`as`）だけを、`webcrypto.<型>` から同じ名前のグローバルの型に替えた。
型は JavaScript に残らないので、受け付ける値と返す値は変わらない。
`tsc` が出力する core の JavaScript は、変える前とバイト単位で同じである。

テストを変えない理由: 型だけを変え、出力する JavaScript が変わらないので、振る舞いは変わらない。今のテストが同じ期待で通る。
