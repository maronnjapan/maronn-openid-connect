import { backchannelAuthenticationRoute } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(backchannelAuthenticationRoute);
