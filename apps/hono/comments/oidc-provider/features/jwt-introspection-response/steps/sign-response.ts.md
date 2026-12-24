## signIntrospectionResponse

JWT 形式が求められたら、署名付きの JWT で応答する。

`Accept` ヘッダーが `application/token-introspection+jwt` を示す呼び出し元には、イントロスペクションのレスポンスを署名付きの JWT にし、`Content-Type` をそのメディアタイプにして返す。
JWT にする前に、レスポンスを呼び出し元に見せてよい内容に絞り、レスポンスには `Cache-Control: no-store` を付ける。
それ以外のリクエスト（`Accept` がない、`application/json`、ワイルドカード）では `undefined` を返し、次の `respond` ステップが JSON で応答する。
設定した署名方式の鍵が登録されていなければ例外を投げ、`server_error` の応答になる。

このステップはクライアントの認証とトークンの検索の後に置くので、`Accept` ヘッダーでそのどちらかを飛ばすことはできない（RFC 9701 §8.2 のダウングレードの防止）。

@spec RFC 9701 §4
@spec RFC 9701 §5

[^1]: 署名付きの JWT にする前に、レスポンスのメンバーを、認証した呼び出し元に見せてよいものに絞る（RFC 9701 §3、§5）。呼び出し元が、トークンの発行先のクライアントでも `aud` に含まれるものでもなければ、登録されていないトークンと区別できない `{ active: false }` にする。
[^2]: 成功のレスポンスは JWS のコンパクト形式の文字列そのもので、専用のメディアタイプ（`application/token-introspection+jwt`）で返す（RFC 9701 §5）。
