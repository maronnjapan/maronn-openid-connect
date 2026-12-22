import { checkSessionOriginRoute } from '../../../../_oidc-provider/features/session-management/endpoints/check-session/pages';
import { routeHandlers } from '../../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET } = routeHandlers(checkSessionOriginRoute);
