import { tokenRoute } from '../_oidc-provider/endpoints/token/pipeline';
import { routeHandlers } from '../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(tokenRoute);
