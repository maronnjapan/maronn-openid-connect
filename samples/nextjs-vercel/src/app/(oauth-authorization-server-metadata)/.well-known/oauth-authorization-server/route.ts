import { authorizationServerMetadataRoute } from '../../../_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline';
import { routeHandlers } from '../../../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, OPTIONS } = routeHandlers(authorizationServerMetadataRoute);
