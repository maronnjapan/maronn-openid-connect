---
title: "成功の応答に session_state を付ける"
description: session-management の機能を有効にした OP が、どの成功の認可レスポンスに session_state を付け、その値を何から計算するかを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - OIDC Session Management 1.0 §2
  - OIDC Core 1.0 §3.2.2.5
  - OIDC Core 1.0 §3.3.2.5
  - OIDC Session Management 1.0 §3.2
focus: [response]
conformance:
  - oidcc-session-management-rp-initiated-logout
---

## このページを読む目的

Session Management を有効にした OP が、成功の認可レスポンスに `session_state` を付けることと、その値の計算の入力を、条文から辿るためのページです。
`session_state` は、RP が後で check_session_iframe に送る値で、OP の iframe が同じ値を計算し直せる必要があります。
このケースは、[check_session_iframe と session_state を出す](../) の 4 つのケースの最初です。
読んだ後は、エラーの応答にも付けるかを選ぶ [エラーの応答の session_state](./session-state-in-error/) へ進んでください。

## 判断してほしいこと

このケースは、仕様どおりと見立てました。
ただし、`session-management` の機能のコードは、問い 9 のケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の答えを待ってから実装します。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- 認可コードフロー、インプリシットフロー、ハイブリッドフローの、すべての成功の認可レスポンスに `session_state` を付けること。
- 値を、`client_id`、redirect_uri のオリジン、OP のブラウザ状態、応答ごとのソルトから計算すること。
- オリジンを持たない redirect_uri（ネイティブアプリのカスタムスキームなど）への応答にも、文字列 `null` をオリジンとして計算した `session_state` を付けること。この点は 2026-12-15 の問いに含めていないので、選ぶ余地があると考えるなら返してください。

## いま見ているところ

図の「認可レスポンスを返す」の箱です。
親の実装方針の「認可レスポンスに session_state を付け、ブラウザ状態の Cookie を置く」で示した `sessionStateResponseOf()` から出てきた検討です。
この関数は、`session.authorizationResponse` のフックとして base の `authorizationResponseExtrasOf()` から呼ばれ、`session_state` のパラメーターとブラウザ状態の Cookie を返します。
base は、認可エンドポイント、同意の画面、インプリシットフロー、ハイブリッドフローで成功の認可レスポンスを組み立てる場所で、返ったパラメーターを応答に足します。

関わるケースは 2 つです。
エラーの応答に付けるかは、仕様が SHOULD で求めることなので、ケース [エラーの応答の session_state](./session-state-in-error/) で選びます。
計算に使うブラウザ状態がどの値かは、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で選びます。

## したこと

まだ実装していません。
`session-management` の機能を有効にした OP は、次のようにする計画です。

- ブラウザのセッションでエンドユーザーを認証した成功の認可レスポンスのすべてに、`session_state` のパラメーターを付けます。OP が答える `response_type` のすべてが対象で、`prompt=none` で画面を出さずに返す応答と、同意の画面の後に返す応答の両方に付けます。レスポンスモード（クエリ、フラグメント、`form_post`、JARM）は、ほかのパラメーターと同じに `session_state` を運びます。
- 値は、`client_id`、応答を受け取る redirect_uri のオリジン（`originOf()`）、OP のブラウザ状態、応答ごとのソルトを空白でつないだ文字列の SHA-256 を 16 進数で表し、`.` とソルトを続けたものです（`computeSessionState()`）。
- ソルトは、応答ごとに 16 バイトの乱数を base64url で表した値です。
- 同じ応答に、ブラウザ状態の Cookie を付けます。Cookie の値と属性は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) の答えで決まります。
- redirect_uri が `http` と `https` 以外のスキームで、`originOf()` が `null` を返すときは、文字列 `null` をオリジンとして計算します。

## 根拠

実装するのは、成功の認可レスポンスに `session_state` を足すフックです。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. どの応答に `session_state` を付けるか
2. `session_state` の値に、どんな形の決まりがあるか
3. 値を何から計算すれば、iframe が同じ値を計算し直せるか

**なぜこの条文を引くか**：`session_state` を返すことは、Session Management 1.0 の §2 が定めています。
返す応答と強さ、値の形を確かめるために、パラメーターの説明までを引きます。

> When the OP supports session management, it MUST
> also return the Session State as an additional "session_state"
> parameter in the Authentication Response and SHOULD also return the
> Session State as an additional "session_state" parameter in the
> Authentication Error Response. The OpenID Connect Authentication
> Response is specified in Section 3.1.2.5 of OpenID Connect Core 1.0.
> The OpenID Connect Authentication Error Response is specified in
> Section 3.1.2.6 of OpenID Connect Core 1.0.
>
> This parameter is:
>
> session_state
>
> Session State. JSON [RFC7159] string that represents the End-User's
> login state at the OP. It MUST NOT contain the space (" ")
> character. This value is opaque to the RP. This is REQUIRED if
> session management is supported.
>
> — OIDC Session Management 1.0 §2

**この条文から決まること**：Session Management に対応する OP は、成功の認可レスポンス（Authentication Response）に `session_state` を返さなければなりません（MUST）。
エラーの応答に返すのは SHOULD なので、別のケースで選びます。
値は空白を含んではならず（MUST NOT）、RP からは中身の見えない値です。
条文は、成功の認可レスポンスとして、OpenID Connect Core 1.0 の認可コードフローの応答を名指しています。

**なぜこの条文を引くか**：§2 が名指すのは認可コードフローの応答なので、インプリシットフローの成功の応答も同じ Authentication Response にあたるかを、OIDC Core 1.0 で確かめます。

> When using the Implicit Flow, Authentication Responses are made in
> the same manner as for the Authorization Code Flow, as defined in
> Section 3.1.2.5, with the exception of the differences specified in
> this section.
>
> — OIDC Core 1.0 §3.2.2.5

**この条文から決まること**：インプリシットフローの成功の応答も、認可コードフローと同じ Authentication Response で、違いはパラメーターと返し方だけです。
そのため、`id_token` と `id_token token` の成功の応答にも `session_state` を付けます。

**なぜこの条文を引くか**：ハイブリッドフローの成功の応答についても、同じことを OIDC Core 1.0 で確かめます。

> When using the Hybrid Flow, Authentication Responses are made in the
> same manner as for the Implicit Flow, as defined in Section 3.2.2.5,
> with the exception of the differences specified in this section.
>
> — OIDC Core 1.0 §3.3.2.5

**この条文から決まること**：ハイブリッドフローの成功の応答も Authentication Response なので、`code id_token`、`code token`、`code id_token token` の成功の応答にも `session_state` を付けます。

**なぜこの条文を引くか**：値を何から計算するかは、§2 のパラメーターの説明の後に書かれています。
サーバーの計算の入力を決めるために引きます。

> The Session State value is initially calculated on the server. The
> same Session State value is also recalculated by the OP iframe in the
> User Agent. The generation of suitable Session State values is
> specified in Section 3.2, and is based on a salted cryptographic hash
> of Client ID, origin URL, and OP User Agent state. For the origin
> URL, the server can use the origin URL of the Authentication
> Response, following the algorithm specified in Section 4 of RFC 6454
> [RFC6454].
>
> — OIDC Session Management 1.0 §2

**この条文から決まること**：値は、サーバーが最初に計算し、iframe が同じ値を計算し直します。
入力は Client ID、オリジン、OP のブラウザ状態で、ソルトを付けた暗号学的なハッシュにします。
オリジンには、認可レスポンスのオリジン、つまり応答を受け取る redirect_uri のオリジンを使えます。
`originOf()` は、redirect_uri からこのオリジンを求める関数です。

**なぜこの条文を引くか**：iframe が何から計算し直すかは、OP の iframe を定める §3.2 が決めています。
サーバーの計算の入力を、iframe の入力に合わせるために引きます。

> The OP iframe has access to User Agent state at the OP (in a cookie
> or in HTML5 storage) that it uses to calculate and compare with the
> OP session state that was passed by the RP. The OP iframe MUST
> recalculate it from the previously obtained Client ID, the source
> origin URL (from the postMessage), and the current OP User Agent
> state. The session state includes all of this information for
> privacy reasons, so that different clients active in the same User
> Agent have distinct session state values.
>
> — OIDC Session Management 1.0 §3.2

**この条文から決まること**：iframe は、Client ID、メッセージの送り主のオリジン、いまのブラウザ状態から計算し直さなければなりません（MUST）。
RP のページが redirect_uri と同じオリジンにあれば、送り主のオリジンは redirect_uri のオリジンと一致するので、サーバーも redirect_uri のオリジンで計算します。
Client ID を入れるので、同じブラウザでも、クライアントごとに値が変わります。
計算の式（SHA-256 と 16 進数、ソルトのつなぎ方）は、iframe と同じ式であればよく、RP から中身は見えないので、OP の振る舞いではなく実装の判断として、親の実装方針に書きました。

引いた条文を合わせて読むと、成功の認可レスポンスのすべてに `session_state` を付けることは MUST で、インプリシットフローとハイブリッドフローの応答も含まれます。
値の入力も、iframe が計算し直す入力に合わせるので、選ぶ余地はありません。
残るのは、ブラウザ状態の値と、オリジンを持たない redirect_uri の扱いです。
ブラウザ状態の値は、ケース [OP のブラウザ状態の置き場所](./browser-state-cookie/) で選びます。
オリジンを持たない redirect_uri には、MUST に従って `session_state` を付け、オリジンには文字列 `null` を使う計画です。
そのような redirect_uri だけを登録したクライアントのメッセージは、iframe がオリジンを確かめて断るので（[check_session_iframe の応答](./check-session-iframe/)）、この値が比べられることはありません。

## 確かめ方

テストは、実装するときに書く予定です。
いまあるのは、純関数のテストだけです。

- `packages/experimental/src/session-management/session-state.test.ts`（いまあるファイル）：`computeSessionState()` が、`client_id`、オリジン、ブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 の 16 進数に `.` とソルトを続けた値を返すこと、ブラウザ状態が変わると値が変わること、空白か `.` を含むソルトを `TypeError` で断ることを確かめています。`originOf()` が既定のポートを省いたオリジンを返すことと、解析できない URI と `http`・`https` 以外のスキームで `null` を返すことも確かめています。
- `features/session-management/browser-state.test.ts`（新しいファイル）：`sessionStateResponseOf()` が、16 進数 64 文字、`.`、ソルトの形の `session_state` と、ブラウザ状態の Cookie を返すことと、呼ぶたびにソルトが変わることを確かめます。
- `features/feature.test.ts`：`authorizationResponseExtrasOf()` が、フックを持つ機能の値をつなぎ、フックが無ければ空のパラメーターと空の配列を返すことを確かめます。
- 成功の認可レスポンスを組み立てる場所のテスト（認可エンドポイント、同意、インプリシットフロー、ハイブリッドフロー）に、機能を有効にしたときに `session_state` が付くことを確かめるテストを足します。
- Next.js の同じファイルにも、同じテストを置きます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-session-management-rp-initiated-logout`：最初の認可の後、認可レスポンスから `session_state` を読み、無ければその場で止まります。読んだ値を check_session_iframe に送り、`unchanged` が返ることを確かめます。認定には、OP が答えるすべての `response_type` でこの計画を出すので、どのフローの成功の応答にも `session_state` が要ります。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、記録を足した。
