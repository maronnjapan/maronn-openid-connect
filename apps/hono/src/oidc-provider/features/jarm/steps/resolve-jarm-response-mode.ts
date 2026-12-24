import {
  AuthorizationError,
  AuthorizationErrorCode,
  responseTypeIncludes,
  type AuthorizationRequestParams,
  type ClientInfo,
} from '../../../core/index.js';
import { resolveJarmResponseMode } from '../request-mode.js';
import type { AuthorizationResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { step } from '../../../endpoints/step.js';
import { jarmResponseMode, selectJarmSigningKey } from '../response-mode.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'resolve-jarm-response-mode',
  endpoint: 'authorize',
  feature: 'jarm',
  kind: 'resolve',
  label: 'response_mode=query.jwt を解釈する',
  spec: 'JARM §2.3 / §3',
  function: 'resolveJarmResponseContext',
  consumes: ['params', 'effectiveParams', 'client', 'redirectUri', 'state', 'issuer'],
  produces: ['responseMode'],
  removable: false,
});

export function resolveJarmResponseContext(
  deps: Pick<ProviderDependencies, 'signingKeys'>,
  params: AuthorizationRequestParams,
  client: ClientInfo,
  redirectUri: string,
  state: string | undefined,
  issuer: string,
): AuthorizationResponseMode | undefined {
  if (responseTypeIncludes(params.response_type, 'token') || responseTypeIncludes(params.response_type, 'id_token')) {
    return undefined;
  }
  const jarmResolution = resolveJarmResponseMode(params);
  if (jarmResolution.kind === 'unsupported-jwt-mode') {
    // [^jarm.resolve-jarm-response-mode.1]
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'response_mode ' + jarmResolution.requested + ' is not supported',
      redirectUri,
      state,
    );
  }
  if (jarmResolution.kind !== 'jarm') return undefined;
  return jarmResponseMode({ issuer, clientId: client.clientId, signingKey: selectJarmSigningKey(deps) });
}
