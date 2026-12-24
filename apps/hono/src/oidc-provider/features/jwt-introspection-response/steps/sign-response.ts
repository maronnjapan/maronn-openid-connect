import {
  type IntrospectionResponse,
  selectSigningKeyByAlg,
} from '../../../core/index.js';
import { TOKEN_INTROSPECTION_JWT_MEDIA_TYPE, acceptsIntrospectionJwt } from '../accept.js';
import { createIntrospectionResponseJwt } from '../response-jwt.js';
import { restrictIntrospectionResponseToCaller } from '../audience.js';
import { respondIntrospection } from '../../introspection/endpoints/introspection/steps/respond.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'sign-response',
  endpoint: 'introspection',
  feature: 'jwt-introspection-response',
  kind: 'dispatch',
  label: '求められたら署名付き JWT で応答する',
  spec: 'RFC 9701 §4 / §5',
  function: 'signIntrospectionResponse',
  consumes: ['request', 'introspection', 'authenticatedClientId'],
  produces: [],
  removable: false,
  after: ['build-response'],
});

export async function signIntrospectionResponse(
  deps: Pick<ProviderDependencies, 'signingKeys' | 'config'>,
  accept: string | null,
  introspection: IntrospectionResponse,
  authenticatedClientId: string,
): Promise<EndpointResponse | undefined> {
  if (!acceptsIntrospectionJwt(accept ?? undefined)) return undefined;

  // [^jwt-introspection-response.sign-response.1]
  const restrictedResponse = restrictIntrospectionResponseToCaller(
    introspection,
    authenticatedClientId,
  );
  const signingAlg = deps.config.introspectionSigningAlg;
  const introspectionSigningKey = selectSigningKeyByAlg(deps.signingKeys, signingAlg);
  const responseJwt = await createIntrospectionResponseJwt({
    issuer: deps.config.issuer,
    audience: authenticatedClientId,
    introspection: restrictedResponse,
    signingKey: introspectionSigningKey,
    signingAlg,
  });
  // [^jwt-introspection-response.sign-response.2]
  return respondIntrospection({
    status: 200,
    text: responseJwt,
    headers: { 'Content-Type': TOKEN_INTROSPECTION_JWT_MEDIA_TYPE },
  });
}
