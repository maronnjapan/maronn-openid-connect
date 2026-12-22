import { introspectionRoute } from '../../_oidc-provider/features/introspection/endpoints/introspection/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(introspectionRoute);
