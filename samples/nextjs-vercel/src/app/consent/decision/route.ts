import { consentDecisionRoute } from '../../_oidc-provider/endpoints/consent/pages';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST } = routeHandlers(consentDecisionRoute);
