import { selectSigningKeyByAlg, type SigningKey } from '../../core/index.js';
import { buildJarmRedirectUrl, createJarmResponseJwt } from './response-jwt.js';
import type {
  AuthorizationResponseMode,
  AuthorizationResponseModeHandler,
} from '../../endpoints/authorize/response-mode.js';
import { contribute } from '../../endpoints/step.js';
import { jarmConfig } from './config.js';
import type { ProviderDependencies } from '../../dependencies.js';

export const contribution = contribute({
  endpoint: 'consent',
  step: 'build-authorization-response',
  feature: 'jarm',
  spec: 'JARM §2.3.1',
});

export const JARM_RESPONSE_MODE_NAME = 'query.jwt';

export function jarmResponseMode(input: {
  issuer: string;
  clientId: string;
  signingKey: SigningKey;
}): AuthorizationResponseMode {
  return {
    name: JARM_RESPONSE_MODE_NAME,
    async respond(redirectUri, parameters) {
      const location = buildJarmRedirectUrl(
        redirectUri,
        await createJarmResponseJwt({
          issuer: input.issuer,
          clientId: input.clientId,
          parameters,
          signingKey: input.signingKey,
          signingAlg: jarmConfig.signingAlg,
          lifetimeSeconds: jarmConfig.jarmResponseLifetimeSeconds,
        }),
      );
      return { method: 'redirect', location };
    },
  };
}

export function selectJarmSigningKey(deps: Pick<ProviderDependencies, 'signingKeys'>): SigningKey {
  return selectSigningKeyByAlg(deps.signingKeys, jarmConfig.signingAlg);
}

export const jarmResponseModeHandler: AuthorizationResponseModeHandler = {
  names: [JARM_RESPONSE_MODE_NAME],
  restore(deps, { clientId, issuer }) {
    return jarmResponseMode({ issuer, clientId, signingKey: selectJarmSigningKey(deps) });
  },
};
