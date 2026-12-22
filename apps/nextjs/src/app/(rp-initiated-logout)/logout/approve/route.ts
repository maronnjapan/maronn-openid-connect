import { logoutApproveRoute } from '../../../_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(logoutApproveRoute);
