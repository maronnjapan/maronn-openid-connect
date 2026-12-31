import {
  requireEssentialAcrSatisfied,
  resolveAcrAmr,
  type AcrResolver,
  type ValidatedTokenRequest,
  selectPreferredAcr,
  selectRequestedAcrValues,
} from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'resolve-acr-amr',
  endpoint: 'token',
  kind: 'resolve',
  label: 'トークンに含める acr と amr を決める',
  spec: 'OIDC Core 1.0 §3.1.2.1 / §5.5.1.1 / §12.1 / RFC 9068 §2.2.1',
  function: 'resolveTokenAcrAmr',
  consumes: ['subject', 'validatedRequest'],
  produces: ['acr', 'amr'],
  removable: true,
  fallback: true,
});

export async function resolveTokenAcrAmr(
  deps: Pick<ProviderDependencies, 'acrResolver'>,
  input: { subject: string; validatedRequest: ValidatedTokenRequest },
): Promise<{ acr: string | undefined; amr: string[] | undefined }> {
  const { subject, validatedRequest } = input;
  if (validatedRequest.grantType === 'refresh_token') {
    return { acr: validatedRequest.acr, amr: validatedRequest.amr };
  }

  const requestedAcrValues = selectRequestedAcrValues(validatedRequest.acrValues, validatedRequest.claims);

  const acrResolver = deps.acrResolver as AcrResolver | undefined;
  if (acrResolver !== undefined) {
    const { acr, amr } = await resolveAcrAmr({
      subject,
      clientId: validatedRequest.clientId,
      requestedAcrValues,
      loginAmr: validatedRequest.loginAmr,
      acrResolver,
    });
    requireEssentialAcrSatisfied(validatedRequest.claims, acr);
    return { acr, amr };
  }

  const acr = selectPreferredAcr(requestedAcrValues);
  requireEssentialAcrSatisfied(validatedRequest.claims, acr);
  return { acr, amr: undefined };
}
