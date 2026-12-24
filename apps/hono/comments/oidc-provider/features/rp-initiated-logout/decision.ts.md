## decideLogoutFlow

確認画面の要否と、検証済みのクライアントを返す。

`id_token_hint`（ヒント）を有効とみなすのは、`verifiedHint` と `expectedAudience` がどちらも `null` でなく、`clientIdParam` が指定されていればそれが `expectedAudience` と一致するときである。
ヒントが有効なら、`verifiedClientId` に `expectedAudience` を入れて返し、無効なら `null` を入れて返す。

`requiresConfirmation` を false（ヒントの条件からは確認を省ける）にするのは、ヒントが有効で、現在のブラウザのセッションがあり、ヒントの `sub` がセッションのサブジェクトと一致するときだけである。
それ以外はすべて true（確認画面を出す）にする。
この関数は `post_logout_redirect_uri` を見ない。
生成コードは、false のときも、送られた `post_logout_redirect_uri` でリダイレクト先が決まらなければ（`resolvePostLogoutRedirect()` が `null` を返せば）、確認画面を出す（RP-Initiated Logout 1.0 §4）。

RP-Initiated Logout 1.0 §2 は、ログアウトしてよいかをエンドユーザーに確認することを推奨（SHOULD）しているが、この関数は、上の条件を満たすときは確認を省いてよいと解釈している。
RP からのログアウトはエンドユーザー自身の操作であり、有効なヒントは、そのエンドユーザーの ID トークンが実際にその RP に発行されたことを示すためである。

確認画面にした理由は返さない。
理由を画面で区別できると、それがセッションの状態を外から推測する手がかりになるためである。
呼び出し側も、理由を画面に出さない前提である。

@spec RP-Initiated Logout 1.0 §2
