import {
  type TokenClientInfo,
  selectSigningKeyByAlg,
  type SigningKey,
} from '../../../core/index.js';
import {
  ID_JAG_TOKEN_TYPE,
  IdJagError,
  TOKEN_EXCHANGE_GRANT_TYPE,
  matchesIdJagIssuanceRequest,
  processIdJagIssuanceRequest,
} from '@maronn-openid-connect/experimental/id-jag';
import { features } from '../../enabled.js';
import { type TokenRequestBody, TokenEndpointError } from '../../../endpoints/token/response.js';
import { respondToken } from '../../../endpoints/token/steps/respond.js';
import { idJagConfig } from '../config.js';
import { step } from '../../../endpoints/step.js';
import { idTokenHintJwks } from '../../../id-token-hint-jwks.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'dispatch-id-jag-issuance',
  endpoint: 'token',
  feature: 'id-jag',
  kind: 'dispatch',
  label: 'ID-JAG を発行する（Cross-App Access）',
  spec: 'ID-JAG draft §4.3',
  function: 'issueIdJag',
  consumes: ['params', 'tokenClient'],
  produces: [],
  removable: false,
  before: ['dispatch-token-exchange', 'validate-grant-type'],
});

export type IssueIdJagDependencies = Pick<
  ProviderDependencies,
  | 'config'
  | 'signingKeys'
  | 'refreshTokenResolver'
  | 'authenticationSessionResolver'
  | 'jwksProvider'
  | 'idTokenSigningKeys'
>;

export async function issueIdJag(
  deps: IssueIdJagDependencies,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
): Promise<EndpointResponse | undefined> {
  if (!matchesIdJagIssuanceRequest(params)) {
    rejectTokenExchangeWithoutFeature(params, features.some((feature) => feature.id === 'token-exchange'));
    return undefined;
  }

  try {
    const idJagIssuanceConfig = deps.config;
    // [^id-jag.dispatch-id-jag-issuance.1]
    const idJagSigningKeys = (deps.signingKeys as SigningKey[] | undefined) ?? [];
    let idJagSigningKey: SigningKey;
    try {
      idJagSigningKey = selectSigningKeyByAlg(idJagSigningKeys, 'RS256');
    } catch {
      throw new TokenEndpointError({
        status: 500,
        body: { error: 'server_error', error_description: 'No RS256 signing key registered for ID-JAG issuance' },
      });
    }
    // [^id-jag.dispatch-id-jag-issuance.2]
    const idJagJwks = await idTokenHintJwks(deps);

    const idJagIssuanceResponse = await processIdJagIssuanceRequest({
      params,
      client: tokenClient,
      issuer: idJagIssuanceConfig.issuer,
      jwks: idJagJwks,
      signingKey: idJagSigningKey,
      allowedAudiences: idJagConfig.allowedAudiences,
      allowedScopes: idJagConfig.allowedScopes,
      lifetimeSeconds: idJagConfig.idJagLifetimeSeconds,
      allowActorTokens: idJagConfig.allowActorTokens,
      ...(idJagConfig.actorTokenResolver === undefined
        ? {}
        : { actorTokenResolver: idJagConfig.actorTokenResolver }),
      ...(idJagConfig.allowRefreshTokenSubjects
        ? {
            refreshTokenResolver: deps.refreshTokenResolver,
            authenticationSessionResolver: deps.authenticationSessionResolver,
          }
        : {}),
    });

    // [^id-jag.dispatch-id-jag-issuance.3]
    return respondToken({ status: 200, body: idJagIssuanceResponse });
  } catch (error) {
    // [^id-jag.dispatch-id-jag-issuance.4]
    if (error instanceof IdJagError) {
      throw new TokenEndpointError({
        status: error.statusCode,
        body: { error: error.code, error_description: error.errorDescription },
      });
    }
    throw error;
  }
}

export function rejectTokenExchangeWithoutFeature(params: TokenRequestBody, tokenExchangeEnabled: boolean): undefined {
  if (tokenExchangeEnabled || params.grant_type !== TOKEN_EXCHANGE_GRANT_TYPE) return undefined;
  throw new TokenEndpointError({
    status: 400,
    body: {
      error: 'invalid_request',
      error_description: `This authorization server only supports requested_token_type ${ID_JAG_TOKEN_TYPE} for token exchange`,
    },
  });
}
