import { revocationRoute } from '../../_oidc-provider/features/revocation/endpoints/revocation/pipeline';
import { routeHandlers } from '../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { POST, OPTIONS } = routeHandlers(revocationRoute);
