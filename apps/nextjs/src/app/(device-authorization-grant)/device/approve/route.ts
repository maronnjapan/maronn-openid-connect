import { deviceApproveRoute } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/pages';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST } = routeHandlers(deviceApproveRoute);
