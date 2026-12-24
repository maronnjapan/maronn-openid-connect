import {
  AuthorizationError,
  AuthorizationErrorCode,
  type AuthorizationRequestParams,
  type ValidatedAuthorizationRequest,
} from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import { buildDpopConfirmation, parseDpopJkt } from '../binding.js';
import { isDpopError } from '../errors.js';

export const meta = step({
  id: 'validate-dpop-jkt',
  endpoint: 'authorize',
  feature: 'dpop',
  kind: 'validate',
  label: '認可コードを束縛する鍵（dpop_jkt）を確かめる',
  spec: 'RFC 9449 §10',
  function: 'validateDpopJktParameter',
  consumes: ['validatedRequest', 'params', 'effectiveParams', 'requestObjectClaims'],
  optional: ['effectiveParams', 'requestObjectClaims'],
  produces: ['codeConfirmation'],
  removable: false,
  after: ['validate-request'],
  before: ['create-transaction'],
});

export function validateDpopJktParameter(
  validatedRequest: ValidatedAuthorizationRequest,
  params: AuthorizationRequestParams,
  requestObjectClaims: Record<string, unknown> | undefined,
): Readonly<Record<string, string>> | undefined {
  try {
    const value =
      requestObjectClaims !== undefined && 'dpop_jkt' in requestObjectClaims
        ? requestObjectClaims['dpop_jkt']
        : (params as { dpop_jkt?: unknown }).dpop_jkt;
    const jkt = parseDpopJkt(value);
    return jkt === undefined ? undefined : buildDpopConfirmation(jkt);
  } catch (error) {
    if (!isDpopError(error)) throw error;
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      error.errorDescription,
      validatedRequest.redirectUri,
      validatedRequest.state,
    );
  }
}
