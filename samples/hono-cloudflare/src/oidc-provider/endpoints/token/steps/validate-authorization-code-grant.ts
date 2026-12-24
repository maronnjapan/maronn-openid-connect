import {
  type TokenRequestParams,
  resolveAuthorizationCode,
  validateAuthorizationCodeUnused,
  validateAuthorizationCodeClient,
  validateAuthorizationCodeExpiration,
  validateAuthorizationCodeRedirectUri,
  verifyAuthorizationCodePkce,
  consumeAuthorizationCode,
  buildValidatedAuthorizationCodeRequest,
  type ValidatedAuthorizationCodeRequest,
} from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-authorization-code-grant',
  endpoint: 'token',
  kind: 'validate',
  label: 'authorization_code グラントを検証する',
  spec: 'OAuth 2.1 §4.1.2 / RFC 7636 / OIDC Core 1.0 §3.1.3.2',
  function: 'validateAuthorizationCodeGrant',
  consumes: ['params', 'authenticatedClientId', 'grantType', 'refreshTokenRequest'],
  optional: ['refreshTokenRequest'],
  produces: ['validatedRequest'],
  removable: false,
});

export async function validateAuthorizationCodeGrant(
  deps: Pick<ProviderDependencies, 'authCodeResolver'>,
  params: TokenRequestParams,
  authenticatedClientId: string,
): Promise<ValidatedAuthorizationCodeRequest> {
  const authorizationCodeResolver = deps.authCodeResolver;

  const { code, authorizationCode } = await resolveAuthorizationCode(
    params,
    authorizationCodeResolver,
  );

  await validateAuthorizationCodeUnused(
    authorizationCode,
    authorizationCodeResolver,
  );

  validateAuthorizationCodeClient(authorizationCode, authenticatedClientId);
  validateAuthorizationCodeExpiration(authorizationCode);

  validateAuthorizationCodeRedirectUri(
    authorizationCode,
    params.redirect_uri,
  );

  const codeVerified = await verifyAuthorizationCodePkce(
    authorizationCode,
    params.code_verifier,
  );

  await consumeAuthorizationCode(code, authorizationCodeResolver);

  return buildValidatedAuthorizationCodeRequest(
    code,
    authorizationCode,
    authenticatedClientId,
    codeVerified,
  );
}
