import { cibaLoginRoute } from '../../../_oidc-provider/features/ciba/endpoints/ciba/page';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(cibaLoginRoute);
