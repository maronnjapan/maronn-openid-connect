import {
  GOOGLE_GSI_CLIENT_SCRIPT_URL,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
import type { LoginMethodView } from '../../endpoints/login/login-method-view';
import type { PageInput } from '../../pages/react-page';
import { GOOGLE_LOGIN_ID } from './login-method';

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

export const googleLoginMethodView: LoginMethodView<GoogleSignInAttributes> = {
  id: GOOGLE_LOGIN_ID,
  render(googleSignIn, { Script }) {
    return <GoogleSignInButton googleSignIn={googleSignIn} Script={Script} />;
  },
};
