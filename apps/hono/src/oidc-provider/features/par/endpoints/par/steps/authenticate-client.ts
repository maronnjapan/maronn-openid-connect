import type { MutualTlsClientAuthentication } from '../../../../../core/index.js';
import { getClientKeyResolver } from '../../../../../client-jwks-uri.js';
import type { RegisteredClient } from '../../../../../config.js';
import { parConfig } from '../../../config.js';
import { resolvePushedRequestObject, rejectForbiddenParParams, resolveParClient, toParError } from '../../../par-request.js';
import { verifyPresentedClientCredential, type VerifyPresentedClientCredentialDependencies } from '../../../../../client-auth.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'authenticate-client',
  endpoint: 'par',
  feature: 'par',
  kind: 'validate',
  label: 'プッシュしたクライアントを認証する',
  spec: 'RFC 9126 §2.1',
  function: 'authenticatePushingClient',
  consumes: ['params', 'authorization', 'mutualTls'],
  optional: ['mutualTls'],
  produces: ['clientId', 'pushedParams'],
  removable: false,
});

export async function authenticatePushingClient(
  deps: Pick<ProviderDependencies, 'clientResolver'> & VerifyPresentedClientCredentialDependencies,
  params: Record<string, string>,
  authorization: string,
  mutualTls?: MutualTlsClientAuthentication,
): Promise<{ clientId: string; pushedParams: Record<string, string> }> {
  const clientResolver = deps.clientResolver;

  const algorithms = parConfig.signedRequestAlgorithms;
  if (!algorithms) rejectForbiddenParParams(params);

  const { client, presented } = await resolveParClient({ params, authorizationHeader: authorization, clientResolver, mutualTls });
  try {
    await verifyPresentedClientCredential(deps, client, presented, '/par');
  } catch (error) {
    throw toParError(error);
  }
  const clientId = presented.clientId;

  // [^par.par.authenticate-client.1]
  const { client_assertion_type: _assertionType, client_assertion: _assertion, ...requestParams } = params;
  if (algorithms) {
    const keys = getClientKeyResolver(deps);
    const registered = client as RegisteredClient;
    const pushedParams = await resolvePushedRequestObject(requestParams, {
      clientId, issuer: deps.config.issuer,
      supportedSigningAlgs: [...algorithms],
      ...(registered.requestObjectSigningAlg ? { requiredSigningAlg: registered.requestObjectSigningAlg } : {}),
      loadJwks: ({ kid }) => keys.findClientKeys(clientId, 'request_object', { kid }),
    });
    return { clientId, pushedParams };
  }
  return { clientId, pushedParams: { ...requestParams, client_id: clientId } };
}
