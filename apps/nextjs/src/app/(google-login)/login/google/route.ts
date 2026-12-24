import { loginGoogleRoute } from '../../../_oidc-provider/features/google-login/endpoints/login-google/pages';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(loginGoogleRoute);
