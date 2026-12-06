/**
 * EXTENSION (google-login): the "Sign in with Google" button of the login page.
 */
import Script from 'next/script';
import {
  GOOGLE_GSI_CLIENT_SCRIPT_URL,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
import type { FeatureLoginMethod } from '../feature';
import { buildGoogleSignIn } from './sign-in';

/**
 * The "Sign in with Google" button of the login page; nothing until
 * config.googleLogin is set. describe() builds the GIS configuration of the
 * transaction (sign-in.ts), and render() shows the button with it.
 */
export const googleLoginMethod: FeatureLoginMethod<GoogleSignInAttributes> = {
  id: 'google',
  describe(deps, { transactionId, transaction }) {
    return buildGoogleSignIn(deps, transactionId, transaction);
  },
  render(googleSignIn) {
    // The three elements GIS needs for redirect mode. googleSignIn holds the
    // g_id_onload attributes (data-ux_mode="redirect", data-login_uri,
    // data-nonce, ...) and spreads straight onto the element; GIS replaces
    // .g_id_signin with the button: style it through the GIS button attributes
    // (data-theme, data-size, data-text, ...).
    return (
      <section aria-label="Sign in with Google">
        <Script src={GOOGLE_GSI_CLIENT_SCRIPT_URL} strategy="afterInteractive" />
        <div {...googleSignIn} />
        <div className="g_id_signin" data-type="standard" />
      </section>
    );
  },
};
