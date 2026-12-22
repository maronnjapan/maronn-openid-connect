import { logoutRoute } from '../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/page';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST } = routeHandlers(logoutRoute);
