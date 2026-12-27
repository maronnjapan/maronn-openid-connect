/** @jsxImportSource hono/jsx */
import type { JSX } from 'hono/jsx/jsx-runtime';
import {
  GOOGLE_GSI_CLIENT_SCRIPT_URL,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
import type { LoginMethodView } from '../../endpoints/login/login-method-view.js';
import type { Views } from '../../views.js';
import { GOOGLE_LOGIN_ID } from './login-method.js';

export interface GoogleSignInParams {
  googleSignIn: GoogleSignInAttributes;
}

declare module '../../views.js' {
  interface Views {
    googleSignInButton?(params: GoogleSignInParams): ViewResult;
  }
}

function defaultGoogleSignInButton(params: GoogleSignInParams): JSX.Element {
  return (
    <>
      <hr />
      <section aria-label="Sign in with Google">
        <script src={GOOGLE_GSI_CLIENT_SCRIPT_URL} async></script>
        <div {...params.googleSignIn}></div>
        <div class="g_id_signin" data-type="standard"></div>
      </section>
    </>
  );
}

export function googleViews(views: Partial<Views>): Required<Pick<Views, 'googleSignInButton'>> {
  return {
    googleSignInButton: views.googleSignInButton ?? defaultGoogleSignInButton,
  };
}

export const googleLoginMethodView: LoginMethodView<GoogleSignInAttributes> = {
  id: GOOGLE_LOGIN_ID,
  render(views, googleSignIn) {
    const screens = googleViews(views);
    return <screens.googleSignInButton googleSignIn={googleSignIn} />;
  },
};
