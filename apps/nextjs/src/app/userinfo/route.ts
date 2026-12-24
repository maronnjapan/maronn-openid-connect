import { userinfoRoute } from '../_oidc-provider/endpoints/userinfo/pipeline';
import { routeHandlers } from '../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, OPTIONS } = routeHandlers(userinfoRoute);
