import {
  type AuthorizationRequestParams,
  type ClientInfo,
  resolveAuthorizationRedirectUri,
} from '../../../core/index.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'resolve-redirect-uri',
  endpoint: 'authorize',
  kind: 'resolve',
  label: 'redirect_uri を確定し、エラーの返し先を決める',
  spec: 'OIDC Core 1.0 §3.1.2.1 / RFC 6749 §4.1.2.1',
  function: 'resolveRedirectTarget',
  consumes: ['params', 'effectiveParams', 'client'],
  optional: ['effectiveParams'],
  produces: ['redirectUri', 'state'],
  removable: false,
});

export function resolveRedirectTarget(
  params: AuthorizationRequestParams,
  client: ClientInfo,
): { redirectUri: string; state: string | undefined } {
  const redirectUri = resolveAuthorizationRedirectUri(params, client);
  return { redirectUri, state: params.state };
}
