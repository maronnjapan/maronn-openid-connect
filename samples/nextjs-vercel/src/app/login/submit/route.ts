import { loginSubmitRoute } from '../../_oidc-provider/endpoints/login/pages';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(loginSubmitRoute);
