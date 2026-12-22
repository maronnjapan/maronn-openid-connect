import { cibaApproveRoute } from '../../../_oidc-provider/features/ciba/endpoints/ciba/pages';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(cibaApproveRoute);
