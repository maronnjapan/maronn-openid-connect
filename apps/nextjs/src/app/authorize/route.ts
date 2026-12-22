import { authorizeRoute } from '../_oidc-provider/endpoints/authorize/pages';
import { routeHandlers } from '../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST } = routeHandlers(authorizeRoute);
