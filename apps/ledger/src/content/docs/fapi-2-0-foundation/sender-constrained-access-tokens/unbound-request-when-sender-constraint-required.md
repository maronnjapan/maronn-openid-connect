---
title: "送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、DPoP の鍵にもクライアント証明書にも束縛できないトークンリクエストに何をするか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §5.2
  - WAG draft-02 §9
  - WAG draft-02 §7
focus: [bound]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a token request that binds its tokens to nothing as invalid_request, and leave the code unused'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject an unbound request of the client_credentials grant'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a DPoP-bound access token to a request with a DPoP proof'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a certificate-bound access token to a client registered for certificate-bound access tokens'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › should issue an unbound Bearer token while the setting is off'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should reject a request that binds its tokens to nothing as invalid_request'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should issue a DPoP-bound access token to a request with a DPoP proof'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a Workload Authorization Grant sent without client authentication'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a Workload Authorization Grant sent with valid client credentials'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a Workload Authorization Grant sent with a DPoP proof, which binds nothing of it'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › should redeem a Workload Authorization Grant for a Bearer token while the setting is off'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › when only sender-constrained access tokens are issued › should reject a valid Workload Authorization Grant with invalid_request and call no policy'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › when only sender-constrained access tokens are issued › should give the same answer to an assertion that no registration matches'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › when only sender-constrained access tokens are issued › should put the link for the administrator in error_uri when it is configured'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › when only sender-constrained access tokens are issued › should still leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should reject a Workload Authorization Grant sent without client authentication as invalid_request'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should reject a Workload Authorization Grant sent with valid client credentials as invalid_request'
conformance:
  - fapi2-security-profile-final-ensure-holder-of-key-required
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
prs: [305]
---

## このページを読む目的

設定 `requireSenderConstrainedAccessTokens` を `true` にした OP のトークンエンドポイントが、束縛の決まらないリクエストに何を返すかを決めたページです。
FAPI 2.0 は、送信者制約のあるトークンだけを発行することを求めますが、断り方は決めていません。
設定の形とエラーコードを 3 つの案で比べて選んだ経緯を、ここに残しました。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 設定の既定は `false` で、設定しない OP は、束縛の無いリクエストに、これまでどおり `Bearer` のトークンを発行する。
- `true` のときは、束縛の決まらないトークンリクエストを、グラントの種類によらず、400 の `invalid_request` で拒否する。
- 設定が縛るのは発行だけで、設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで使える。

次の点は、合意の前のこの記録には書いていませんでした。
実装のときに「したこと」へ足したので、これでよいかを確かめてください。

- 検査は、クライアントの認証の後にある。クライアントの認証に失敗したリクエストには、これまでどおり `invalid_client` を先に返す。
- 証明書束縛を登録していないクライアントが証明書だけを提示したリクエストは、束縛が決まらないので拒否する。
- 検査が、束縛を受け取るどのグラントよりも前にあるので、既定の並びでは、アクセストークンを発行しない ID-JAG の発行の、束縛の無いリクエストも拒否する。

次の点は、合意の後に決めました。
合意のときには無かったグラントに、合意した振る舞いを当てはめたものです。
この当てはめでよいかを確かめてください。

- 実験的な機能 `wag-draft-02` が受け付ける Workload Authorization Grant（WAG）も、設定が `true` の OP では引き換えず、400 の `invalid_request` で拒否する。WAG で発行するアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛しない `Bearer` だからである。
- 拒否は、アサーションを検証する前に行う。`error_description` は、認可サーバーの管理者が対処すべきことで始める。
- 設定が `true` の OP では、DPoP proof やクライアント証明書を付けても、WAG は引き換えられない。WAG を使う OP では、この設定を `true` にできない。

## いま見ているところ

図の「束縛が決まったか」です。
[方針 2](../) のコードでは、トークンエンドポイントが、mTLS のブロックと DPoP のブロックの値のうち、先に決まったほうを `requireSenderConstraint()` に渡します。
このケースは、どちらのブロックも値を決めなかったときに、その関数が何をするかを決めています。
同じ設定が認可エンドポイントの側で何をするかは、次のケース [認可エンドポイントでアクセストークンを返す response_type が届いたとき](../access-token-response-type-when-sender-constraint-required/) が決めています。

## したこと

設定 `requireSenderConstrainedAccessTokens` を足しました。既定は `false` です。

- `false`（既定）：これまでと同じです。束縛の無いリクエストには、束縛の無い（`Bearer` の）アクセストークンを発行します。
- `true`：トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、400 の `invalid_request` で拒否します。グラントの種類によらず、トークンエンドポイントが発行するすべてのアクセストークンに効きます。

設定が縛るのは発行だけです。設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで UserInfo エンドポイントで使えます。

束縛の方法（DPoP、証明書束縛）を一つも持たない OP でこの設定を `true` にすると、トークンを発行できません。

検査は、クライアントの認証と、束縛を決めるブロック（証明書束縛、DPoP）の後、束縛を受け取るどのグラントよりも前に行います。クライアントの認証に失敗したリクエストには、これまでどおり `invalid_client` を先に返します。証明書束縛を登録していないクライアントが証明書だけを提示したリクエストは、束縛が決まらないので拒否します。既定の並びでは、ID-JAG の発行（アクセストークンを発行しないグラント）の束縛の無いリクエストも拒否します。

実験的な機能 `wag-draft-02` の Workload Authorization Grant（WAG）だけは、この検査より前で応答するグラントです。この機能は、合意の後に、別の PR #304 で main に入りました。WAG で発行するアクセストークンは、DPoP や mTLS の機能があっても、いつも束縛の無い `Bearer` です。そこで、WAG の引き換えにも同じ設定を読ませました。`true` のときは、WAG を引き換えず、400 の `invalid_request` で拒否します。拒否は、アサーションを検証する前に行います。資格情報を送ったリクエストにも、送らないリクエストにも、DPoP proof やクライアント証明書を付けたリクエストにも、同じ答えを返します。`error_description` は、認可サーバーの管理者が対処すべきことで始まり、WAG の設定に管理者向けのリンク（`errorUris.administrator`）があれば、`error_uri` に入ります。アサーションの `typ` が WAG のものでない jwt-bearer のリクエスト（ID-JAG）は、これまでどおり後ろのブロックへ進み、上の検査を受けます。

## 根拠

実装しているのは、束縛の決まらないトークンリクエストを、設定が `true` のときに断ることです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
FAPI 2.0 が、発行するアクセストークンに何を求めるかと、断るときに使えるエラーコードが、トークンエンドポイントのエラーにあるかです。

**なぜこの条文を引くか**：まず、設定が満たそうとする要求そのものを確かめます。
FAPI 2.0 Security Profile が認可サーバーに求めることを並べた §5.3.2.1 に、発行するアクセストークンの項目があります。

> shall only issue sender-constrained access tokens;
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：FAPI 2.0 の認可サーバーは、送信者制約のあるアクセストークンだけを発行します。
束縛できないリクエストには、トークンを発行できません。
そのリクエストをどのエラーコードで断るかと、汎用の OP がこの要求をいつ有効にするかは、この条文には書かれていません。

**なぜこの条文を引くか**：次に、断るときのエラーコードを探します。
トークンエンドポイントのエラーレスポンスを定めるのは RFC 6749 §5.2 で、リクエストの形が正しくないときのコードがそこにあります。

> invalid_request
>       The request is missing a required parameter, includes an
>       unsupported parameter value (other than grant type),
>       repeats a parameter, includes multiple credentials,
>       utilizes more than one mechanism for authenticating the
>       client, or is otherwise malformed.
>
> — RFC 6749 §5.2

**この条文から決まること**：`invalid_request` は、リクエストに要るものが欠けているときや、ほかの形で正しくないときのコードです。
束縛の無いリクエストにこのコードを使うとは、この条文も書いていません。

FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めますが、束縛できないリクエストを拒否するときのエラーコードは決めていません。
汎用の OP がこの要求をどう有効にするかにも、選ぶ余地があります。

合意の後に main へ入った WAG のグラントについて、さらに 2 つのことを確かめました。
WAG で発行するアクセストークンを束縛する方法が仕様にあるかと、WAG のリクエストを断るときに、応答に何を書くかです。

**なぜこの条文を引くか**：WAG のアクセストークンを DPoP の鍵やクライアント証明書に束縛できるなら、束縛して発行すれば、設定が `true` の OP でも WAG を引き換えられます。
WAG のドラフトが所持の証明について何を定めているかを、未決の課題を並べる §9 で確かめます。

> Proof of possession: the grant is a bearer assertion and no client
> authentication is required; whether to name a hardening (sender-
> constrained access tokens, authenticating the presenting instance,
> or the Platform authenticating as a client) and which, if any, to
> require.
>
> — WAG draft-02 §9

**この条文から決まること**：ドラフトの第 2 版は、送信者制約のあるアクセストークンを使うかどうかを、まだ決めていません。
WAG の対応は、これを受けて、アクセストークンを束縛しない `Bearer` で発行しています（[Agent のアクセストークンを発行する](../../../wag-draft-02/issue-access-token/) が、その発行の形を決めた実装方針です）。
束縛する方法が決まっていないので、設定が `true` の OP が上の FAPI 2.0 の要求を守るには、WAG を引き換えないことになります。

**なぜこの条文を引くか**：次に、WAG のリクエストを断るときの応答を確かめます。
WAG のドラフトは、エラーレスポンスの書き方を §7 で定めています。

> When a token request fails, the Authorization Server SHOULD indicate
> in error_description ([RFC6749], Section 5.2) who must act: an
> administrator of the Authorization Server, if the Workload Identity
> Provider is not trusted or the Agent holds no permission for the
> request; or the Platform, if the assertion is invalid.
>
> — WAG draft-02 §7

**この条文から決まること**：失敗したときは、誰が対処すべきかを `error_description` に書くことが SHOULD です。
条文が挙げる場合に、認可サーバーの設定がそのグラントのトークンを発行させない、という場合はありません。
設定を決めるのは認可サーバーの管理者で、プラットフォームがアサーションを直しても通らないので、対処すべき側を管理者にしました。
エラーコードは、この条文も決めていないので、合意した `invalid_request` のままにしています。

WAG を引き換えないことは、合意した「グラントの種類によらず拒否する」を、合意の後に入ったグラントへ当てはめたものです。
合意のときに WAG は無かったので、この当てはめは、まだ人が確かめていません。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`、拒否は `invalid_request`。束縛の無いトークンを使う既存のクライアントが、そのまま動く。エラーコードは、証明書束縛を登録したクライアントが証明書を出さなかったときと同じになる。OIDF Conformance Suite は、どの組み合わせでも `invalid_request` を受け付ける。
- **案 B**：拒否を `invalid_dpop_proof` にする。`dpop_bound_access_tokens` を登録したクライアントのいまの拒否と同じコードになる。証明書束縛を使うクライアントには合わず、クライアント認証が private_key_jwt で束縛が MTLS の組み合わせでは、Conformance Suite が受け付けない。
- **案 C**：設定を作らず、クライアントごとの登録（`dpop_bound_access_tokens`、`tls_client_certificate_bound_access_tokens`）だけで縛る。OP の変更が要らない。登録を忘れたクライアントには束縛の無いトークンを発行するので、OP として「発行しない」と言えない。

## 確かめ方

- apps/hono の `require-sender-constraint.test.ts`（先頭の `tests` 欄）で、`true` のときに、束縛の無い認可コードのリクエストを 400 の `invalid_request` で拒否して認可コードを使用済みにしないこと、束縛の無い client_credentials のリクエストを拒否すること、DPoP proof のあるリクエストと、証明書束縛を登録したクライアントの証明書のあるリクエストにトークンを発行すること、`false` のときにこれまでどおり `Bearer` のトークンを発行することを確かめています。
- apps/nextjs のトークンエンドポイントのテスト（`token/route.test.ts`）でも、`true` のときの拒否と、DPoP proof のあるリクエストへの発行を確かめています。
- WAG については、apps/hono の `require-sender-constraint.test.ts` で、`true` のときに、資格情報を送らないリクエスト、資格情報を送ったリクエスト、DPoP proof を付けたリクエストの WAG を、どれも 400 の `invalid_request` で拒否することと、`false` のときにこれまでどおり `Bearer` のトークンに引き換えることを確かめています。`redemption.test.ts` では、登録の方針を呼ばずに拒否すること、どの登録にも一致しないアサーションにも同じ答えを返すこと、管理者向けのリンクが `error_uri` に入ること、`typ` がほかの値のアサーションを後ろへ渡すことを確かめています。apps/nextjs の `token/route.test.ts` でも、資格情報を送らないリクエストと送ったリクエストの拒否を確かめています。起動した OP に HTTP で WAG を送っての確認は、していません。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` に HTTP でリクエストを送り、DPoP proof の無いリフレッシュのリクエストを 400 の `invalid_request` で拒否し、DPoP proof のあるリクエストに `DPoP` のトークンを発行することを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-holder-of-key-required` で、束縛の無いトークンリクエストが拒否されることを検査します。DPoP のときにこのモジュールが受け付けるエラーは、400 の `invalid_request`、`invalid_grant`、`invalid_dpop_proof` です（Suite の master、2026-12-09 のソースで確かめた）。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。プランのクライアントには `dpop_bound_access_tokens` を登録せず、この設定の拒否を検査させます。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、クライアントを `dpop_bound_access_tokens: true` で登録していたので、このモジュールは設定が無くても通りました。プランの足し方と、まだ実行していない理由は、[方針 4](../../checks-and-release/) に書きました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「送信者制約も書いてくれた内容でいい」と言った。提案（案 A：個別の設定、既定は false、true のときは束縛できないトークンリクエストを invalid_request で拒否し、発行済みの Bearer のトークンは期限まで使える）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録を、対応とケースの二段だった台帳の形へ移した。提案の中身は変えていない。
- 設定 `requireSenderConstrainedAccessTokens` のトークンエンドポイントの検査（`[require-sender-constraint]`）を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「送信者制約のないアクセストークンを発行しない」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）が入った main を PR #305 に取り込んだ。WAG のグラントは、この検査より前で、束縛の無い `Bearer` のトークンを発行する。合意した「グラントの種類によらず拒否する」を WAG にも当てはめ、設定が `true` の OP では WAG を 400 の `invalid_request` で拒否するようにした。「判断してほしいこと」「したこと」「根拠」「確かめ方」に、WAG のことを足した。合意した案、既定、エラーコードは変えていない。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` の `redeemPresentedWagDraft02` にある。
