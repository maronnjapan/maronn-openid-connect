/**
 * EXTENSION (google-login) — the view of the "Sign in with Google" button on
 * the login page.
 */
import {
  GOOGLE_GSI_CLIENT_SCRIPT_URL,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
import type { LoginMethodView } from '../../endpoints/login/login-method-view';
import type { PageInput } from '../../pages/react-page';

/**
 * 「Google でログイン」のボタンを描画する。
 *
 * GIS のスクリプト（`Script` が、React がページを引き継いだあとに読み込む）、リダイレクトモードの設定を属性として付けた `g_id_onload` 要素、GIS がボタンに置き換える `g_id_signin` 要素を置く。
 * `googleSignIn` は `g_id_onload` の属性（`data-ux_mode="redirect"`、`data-login_uri`、`data-nonce` など）で、そのまま要素に展開する。
 * ボタンからログインすると、Google がその設定の `login_uri` へ ID トークンを POST で送る。
 * ボタンの見た目は、`g_id_signin` 要素の GIS の属性（`data-theme`、`data-size`、`data-text` など）で変える。
 */
export function GoogleSignInButton({
  googleSignIn,
  Script,
}: {
  googleSignIn: GoogleSignInAttributes;
  Script: PageInput['Script'];
}) {
  return (
    <section aria-label="Sign in with Google">
      <Script src={GOOGLE_GSI_CLIENT_SCRIPT_URL} />
      <div {...googleSignIn} />
      <div className="g_id_signin" data-type="standard" />
    </section>
  );
}

/** How the login page shows googleLoginMethod (login-method.ts): the "Sign in with Google" button. */
export const googleLoginMethodView: LoginMethodView<GoogleSignInAttributes> = {
  id: 'google',
  render(googleSignIn, { Script }) {
    return <GoogleSignInButton googleSignIn={googleSignIn} Script={Script} />;
  },
};
