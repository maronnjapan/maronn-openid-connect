import { loginPage } from '../_oidc-provider/endpoints/login/pages';
import { pageComponent } from '../_oidc-provider/nextjs';

export const dynamic = 'force-dynamic';

export default pageComponent(loginPage);
