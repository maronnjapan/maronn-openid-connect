## assertGoogleLoginUri

`loginUri` が GIS で使える URL であることを検証する。

GIS のリダイレクトモードの `login_uri` として、次の条件をすべて満たすことを確かめる。
- 絶対 URL である。
- HTTPS である（`localhost`、`127.0.0.1`、`[::1]` に限り HTTP を許す）。
- フラグメントを含まない。

@throws {TypeError} どれかの条件を満たさないとき

## buildGoogleSignInAttributes

`g_id_onload` 要素に付ける属性のオブジェクトを返す。

リダイレクトモードに必要な `data-ux_mode="redirect"`、`data-login_uri`、`data-nonce` は必ず含める。
`loginHint` と `hostedDomain` は、渡したときだけ `data-login_hint` と `data-hd` として加え、渡さなければキーごと省く。

返すのは属性名をキーにしたプレーンなオブジェクトなので、React の `<div {...attributes} />`、Vue.js の `<div v-bind="attributes" />`、文字列テンプレートの `<div ${googleSignInAttributesToHtml(attributes)}></div>` のどれにもそのまま渡せる。

@throws {TypeError} `clientId` か `nonce` が空のとき、または `loginUri` が {@link assertGoogleLoginUri} の条件を満たさないとき

## escapeHtmlAttribute

文字列を HTML の属性値用にエスケープして返す。

`&`、`<`、`>`、`"`、`'` を文字参照（`&amp;`、`&lt;`、`&gt;`、`&quot;`、`&#39;`）に置き換える。

## googleSignInAttributesToHtml

属性を `name="value"` の形で並べた文字列を返す。

React や Vue.js と違って属性のオブジェクトを直接受け取れない、プレーンな HTML の文字列テンプレートで使う。
値は文字列にしてから HTML の属性値としてエスケープし、値が `undefined` の属性は省いて、残りを半角空白でつなぐ。
{@link buildGoogleSignInAttributes} の結果に、ほかの GIS の属性を足したオブジェクトも渡せる。

属性名を通じたインジェクションを防ぐため、属性名も HTML の属性名として使える文字だけでできているかを確かめる。

@throws {TypeError} 属性名に、HTML の属性名として使えない文字が含まれるとき
