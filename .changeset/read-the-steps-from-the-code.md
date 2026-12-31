---
'@maronn-openid-connect/cli': minor
---

生成するコードの `pipeline.ts` から、ステップの見出しのコメント（`// [parse-request] …` など）を消した。`maronn-oidc explain` は、ストアやリゾルバのメソッドから実装までたどれるようになった。

- 生成するコードの動きは変わらない。`steps.config.ts` の関数を呼ぶ行に付いていた `// [after-…]` のコメントも出力しない。
- ステップの始まりは、`steps/` の関数を呼ぶ文で分かる。ステップの名前と仕様の節は、ステップのファイルの `meta` と、`maronn-oidc graph --detail steps` の図にある。
- 同意、認可、トークンのステップの一部で、引数と戻り値を変えた。`issueAccessToken()` は発行時刻（`issuedAt`）を引数で受け取らず、自分で決めて返す。`completePromptNoneRequest()`、`reuseExistingSession()`、`rejectCombinedPromptNone()` は `prompt` の値を、`buildApprovedConsentRedirect()` と `denyAuthorizationRequest()` などは `issuer` を、引数で受け取らずに自分で読む。
- `explain` は、ストアやリゾルバのメソッドを `AccessTokenStorage.set` のように表示し、その下の `⇒` の行に実装の場所を出す。`--db sql` や `--db kv` を付けると、その保存先の実装を表示する。
- `explain` が見落としていた、`...accessTokenRecordOf(binding)` のような呼び出しも出るようになった。
- `explain --format json` に、呼び出すメソッドと実装の一覧（`members`）を足した。`graph --format json` のステップの `dynamicCalls` は無くなり、メソッドの ID を並べた `members` に代わった。
- `--flow` の文書から、`/authorize` の `issue-authorization-code` を、それを呼ぶ `authenticate-silently` と `reuse-session` と一緒に外しても、`generate` がエラーで止まらないようにした。
