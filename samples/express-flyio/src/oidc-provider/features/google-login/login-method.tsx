/** @jsxImportSource hono/jsx */
import type { GoogleSignInAttributes } from '@maronn-openid-connect/google-login/sign-in';
import type { FeatureLoginMethod } from '../feature.js';
import { buildGoogleSignIn } from './sign-in.js';
import { googleViews } from './views.js';

/**
 * The "Sign in with Google" button of the login page; nothing until
 * config.googleLogin is set. describe() builds the GIS configuration of the
 * transaction (sign-in.ts), and render() shows it with the
 * googleSignInButton view of the request.
 */
export const googleLoginMethod: FeatureLoginMethod<GoogleSignInAttributes> = {
  id: 'google',
  describe(deps, { transactionId, transaction }) {
    return buildGoogleSignIn(deps, transactionId, transaction);
  },
  render(c, googleSignIn) {
    const views = googleViews(c);
    return <views.googleSignInButton googleSignIn={googleSignIn} />;
  },
};
