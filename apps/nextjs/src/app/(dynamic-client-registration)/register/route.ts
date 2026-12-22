import { registerRoute } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(registerRoute);
