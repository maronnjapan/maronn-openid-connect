## validateCibaClientScope

使えないスコープがあれば `invalid_scope` を投げる。

まず、OP が宣言していないスコープの要求を拒否する（RFC 6749 §3.3）。
判定には `/authorize` と同じ許可リスト（`scopes.ts`）を使い、`offline_access` は判定から外す。
独自のスコープを宣言していない間は、どの値もこの判定を通る。
次に、スコープの一覧（`client.scope`）を登録したクライアントが、一覧にないスコープを要求していれば拒否する（RFC 7591 §2）。
これも `/authorize` と同じ規則である。

@spec RFC 6749 §3.3
@spec RFC 7591 §2
@throws {BackchannelAuthenticationError} `invalid_scope`: OP が宣言していないスコープか、クライアントが登録していないスコープを要求しているとき。

[^1]: OP が宣言していないスコープを、`/authorize` と同じ許可リスト（`scopes.ts`）で拒否する（RFC 6749 §3.3）。未知のスコープを含むリクエストをストアに保存しないよう、リクエストの作成より前に確かめる。`offline_access` は判定から外す。`processBackchannelAuthenticationRequest()` は許可できない `offline_access` を独自の方針で無視する（OIDC Core 1.0 §11）ので、ここで拒否すると、無視されるはずの値でリクエスト全体が失敗してしまう。
