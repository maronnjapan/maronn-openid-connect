import { deviceAuthorizationRoute } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(deviceAuthorizationRoute);
