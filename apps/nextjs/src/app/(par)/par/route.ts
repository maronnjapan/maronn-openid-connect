import { parRoute } from '../../_oidc-provider/features/par/endpoints/par/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(parRoute);
