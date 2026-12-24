import { consentPage } from '../_oidc-provider/endpoints/consent/pages';
import { pageComponent } from '../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';

export default pageComponent(consentPage);
