import { discoveryRoute } from '../../_oidc-provider/endpoints/discovery/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, OPTIONS } = routeHandlers(discoveryRoute);
