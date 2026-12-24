## SessionResolver.resolve

ログイン中の OP のセッションを探して返す。

## ConsentResolver.hasConsent

要求したスコープがすべて同意済みなら true を返す。

## ConsentResolver.recordConsent

エンドユーザーが同意したスコープを記録する。

## ConsentResolver.revokeConsent

`subject` が `clientId` に与えた同意をすべて失効させる。

## AuthTransactionStore.get

`key` のトランザクションを返す。

## AuthTransactionStore.put

トランザクションを `key` でストアに保存する。

## validateTransactionId

Reject missing or mismatched transaction IDs before looking up or changing a transaction.

## getTransactionIdFromUrl

Return the URL's transaction ID, or undefined when it is missing, empty or repeated.

## buildTransactionPath

Return a screen path with the transaction ID encoded in its query.

## createAuthTransaction

認可リクエストからトランザクションを作って返す。

有効期間は `options.ttlMs`（既定値は 600,000 ミリ秒、つまり 10 分）で、現在時刻から数える。
中身の組み立ては `buildAuthTransaction()` が行う。
ストアへの保存はしない。

## getAuthTransaction

有効なトランザクションをストアから取得して返す。

ストアのキーは、`txnId` の前に `auth_txn:` を付けた文字列である。

@throws {AuthTransactionError} `transaction_not_found`（ストアにトランザクションがないとき）か `transaction_expired`（有効期限を過ぎているとき）。

## validateCsrfToken

CSRF トークンが違えば `invalid_csrf_token` を投げる。

@throws {AuthTransactionError} `invalid_csrf_token`: 提示された CSRF トークンが空か、トランザクションに保存した値と一致しないとき。

## computeTransactionBindingHash

秘密値の SHA-256 ハッシュを base64url で返す。

呼び出し側は結果を、トランザクションをブラウザに結び付けるためのハッシュ（`bindingHash`）としてトランザクションに保存する。
秘密値そのものではなくハッシュを保存するので、トランザクションのストアが漏れても、そこから有効な Cookie の値を復元できない。

## validateTransactionBinding

開始したブラウザ以外からのトランザクションを拒否する。

認可エンドポイントで Cookie として渡した秘密値（`presentedBindingSecret`）のハッシュを求め、トランザクションに保存したハッシュ（`bindingHash`）と比べる。
比較には {@link timingSafeEqual} を使い、ハッシュの先頭から一致した長さが応答時間から分からないようにする。

`bindingHash` を持たないトランザクションは、どのブラウザが開始したかを確かめられないので拒否する。
ブラウザへの結び付けを使わない構成では、この関数を呼ばない。

OIDC Core 1.0 §3.1.2.3 と §3.1.2.4 は、認可リクエストを送ってきたブラウザのエンドユーザーを認証し、そのエンドユーザーから認可の判断を得ることを前提にしているが、同じブラウザであることを保証する方法は定めていない。
その保証は実装に任されており、この関数は秘密値のハッシュの一致で保証する。

この検証がないと、`transaction_id` が漏れたとき（ブラウザの履歴、アクセスログ、画面共有など）に、第三者が同意画面から CSRF トークンを取得してフローを完了できる。
また、攻撃者が自分のクライアントで開始したトランザクションに被害者を誘導すると、被害者のアカウントで発行された認可コードを攻撃者のクライアントが受け取れてしまう。
どちらも RP 側の `state` の検証では防げず、防げるのは OP 側の結び付けだけである。

@throws {AuthTransactionError} `invalid_transaction_binding`: ハッシュが一致しないとき、秘密値が提示されていないとき、またはトランザクションに `bindingHash` がないとき。
@spec OIDC Core 1.0 §3.1.2.3
@spec OIDC Core 1.0 §3.1.2.4

## handleLoginFailure

失敗回数を数え、上限でトランザクションを削除する。

トランザクションの失敗回数を 1 増やし、再試行できるかどうかと失敗回数を返す。
失敗回数が `maxAttempts` に達したら、トランザクションをストアから削除する。
達していなければ、失敗回数を更新したトランザクションを、残りの有効期間（秒）を指定してストアに保存し直す。
どちらの場合も、渡された `transaction` の `failedAttempts` を書き換える。

## resolvePromptNoneSession

ログイン中のセッションを取得して返す。

`prompt=none` の認可リクエストで、`sessionResolver` からログイン中のセッションを取得する。
`prompt=none` はエンドユーザーの操作を一切伴わないので、セッションがなければログイン画面に移らず、`login_required` のエラーを返す必要がある。
エラーには、クライアントへリダイレクトで返すためのリダイレクト URI と `state` を付ける。

@spec OIDC Core 1.0 §3.1.2.1
@throws {AuthorizationError} `login_required`: ログイン中のセッションがないとき。

## validatePromptNoneIdTokenHint

`id_token_hint` をセッションと照合する。

`prompt=none` の認可リクエストで、呼び出し側が検証した `id_token_hint` のサブジェクトと、ログイン中のセッションのサブジェクトを比べる。
ID トークンの署名、`iss`、`aud`、`exp` の検証は呼び出し側が行う。
core を JWT の検証の実装から切り離しておくためである。

この照合は、同意の確認より前に行う必要がある。
同意はセッションのサブジェクトをキーにして探すので、ヒントが一致しないまま進むと、別のユーザーの同意を参照してしまう。

@spec OIDC Core 1.0 §3.1.2.1
@throws {AuthorizationError} `login_required`: サブジェクトが一致しないとき。

## validatePromptNoneConsent

未同意のスコープがあれば `consent_required` を投げる。

`prompt=none` では同意画面を表示できないので、要求したスコープに同意がなければ `consent_required` のエラーを返す。
同意済みかどうかは、`consentResolver.hasConsent()` に、セッションのサブジェクト、クライアント ID、要求したスコープを渡して確かめる。
`consentResolver` が渡されなければ確かめない（同意を保存しない構成のため）。

@spec OIDC Core 1.0 §3.1.2.1
@throws {AuthorizationError} `consent_required`: 要求したスコープに同意がないとき。

## requiresReauthentication

認証から `maxAge` 秒を超えていれば true を返す。

現在時刻（`now`）と最後の認証時刻（`authTime`）の差が `maxAge` より大きければ、再認証が必要として true を返す。
`maxAge` が 0 以下なら、経過時間によらず true を返す。

`max_age=0` は、エンドユーザーを必ず再認証させることを意味する。
`auth_time` は秒単位の `NumericDate`（OIDC Core 1.0 §2）なので、ログインと認可が同じ秒のうちに起きると `authTime` と `now` が等しくなる。
このとき `now - authTime > 0` は偽になって再認証されないので、`maxAge` が 0 以下の場合を別に扱う。

@spec OIDC Core 1.0 §3.1.2.1

[^1]: `maxAge` が 0 なら必ず再認証を求め、負の値も安全側に倒して再認証を求める（OIDC Core 1.0 §3.1.2.1）。

## completeAuthTransaction

トランザクションを削除し、認可レスポンスの値を返す。

認証に成功したときに呼ぶ。
トランザクションを削除しておくことで、同じトランザクションから認可コードを二度発行できないようにする。
そのため、この関数は認可コードを発行する前に呼ぶ必要がある。
返す値には、`transactionId` としてトランザクションの ID を加える。

[^2]: 認可コードを発行する前にトランザクションを削除し、一度しか使えないようにする。

## validateAuthTransactionExpiration

期限切れなら `transaction_expired` を投げる。

`expiresAt` が `now` 以下なら、トランザクションが期限切れとみなして `AuthTransactionError` を投げる。
`expiresAt` と `now` はエポックミリ秒で渡す。

## evaluateLoginFailure

失敗回数を 1 増やし、再試行できるかを返す。

増やした失敗回数が `maxAttempts`（既定値は 5）未満なら、再試行できる（`canRetry` が true）。
トランザクションの書き換えや保存はしない。

## buildAuthorizationResponseParams

トランザクションから認可レスポンスの値を取り出す。

`scope` は空白で分けて配列にし、トランザクションにない省略可能な項目は含めない。
トランザクションは削除しないので、一度しか使えないようにするには、呼び出し側が削除する。

## buildAuthTransaction

認可リクエストと時刻からトランザクションを組み立てる。

`createdAt` は `now`、`expiresAt` は `now` に `ttlMs` を足した値にし、`failedAttempts` は 0 にする。
時刻と有効期間はミリ秒で受け取る。
`scope` と `prompt` は空白区切りの文字列にし、認可リクエストにない省略可能な項目は含めない。
ストアへの保存はしない。

[^3]: 省略可能なパラメータは、認可リクエストにあるときだけ入れる。
[^4]: 要求された画面の言語（`ui_locales`）とクレームの言語（`claims_locales`）を、変換せずにそのまま入れる（OIDC Core 1.0 §3.1.2.1、§5.2）。ログイン画面、同意画面、クレームの表示で、これらの言語を使えるようにするためである。
[^5]: ブラウザへの結び付けはハッシュだけを保存し、生の秘密値は保存しない。ストアが漏れても、結び付けを偽装できないようにするためである。

## computeAuthTransactionTtlSeconds

残りの有効期間を、ストアに渡す秒数にして返す。

`expiresAt` と `now` はエポックミリ秒で渡す。
秒への換算は切り上げで、結果が 1 未満（期限切れを含む）なら 1 を返す。

## requirePromptNoneSession

セッションを返し、なければ `login_required` を投げる。

`prompt=none` の認可リクエストで、ログイン中のセッションがあることを確かめる。
セッションの取得は呼び出し側が行い、なければ `null` を渡す。
エラーには、クライアントへリダイレクトで返すための `redirectUri` と `state` を付ける。

@spec OIDC Core 1.0 §3.1.2.1

## validatePromptNoneConsentGranted

同意がなければ `consent_required` を投げる。

`prompt=none` の認可リクエストで、要求したスコープへの同意が済んでいることを確かめる。
同意の照会は呼び出し側が行い、結果を `hasConsent` で渡す。
エラーには、クライアントへリダイレクトで返すための `redirectUri` と `state` を付ける。

@spec OIDC Core 1.0 §3.1.2.1
