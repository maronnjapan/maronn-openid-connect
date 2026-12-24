import type { StepAnswer } from '../response.js';
import {
  sanitizeErrorDescription,
  type AuthorizationRequestParams,
  type AuthTransaction,
} from '../../core/index.js';
import {
  plainQueryResponse,
  type AuthorizationResponse,
  type AuthorizationResponseMode,
} from './response-mode.js';

export type AuthorizationOutcome =
  | { kind: 'bad_request'; error: string; errorDescription: string }
  | { kind: 'authorization_response'; response: AuthorizationResponse; cookies?: string[] }
  | { kind: 'login'; transactionId: string; cookies: string[] }
  | { kind: 'consent'; transactionId: string; cookies: string[] }
  | { kind: 'error'; error: string; errorDescription?: string }
  | StepAnswer
  | { kind: 'server_error' };

export type AuthorizationRequestInput = AuthorizationRequestParams & Record<string, string>;

export interface AuthorizationTransaction {
  transactionId: string;
  transaction: AuthTransaction;
  transactionTtlSeconds: number;
}

export function isAuthorizationRequestParams(
  params: unknown,
): params is AuthorizationRequestParams {
  if (typeof params !== 'object' || params === null) return false;
  const p = params as Record<string, unknown>;
  return typeof p['client_id'] === 'string';
}

export async function buildErrorResponse(
  responseMode: AuthorizationResponseMode | undefined,
  redirectUri: string,
  error: string,
  state: string | undefined,
  errorDescription: string | undefined,
  issuer: string,
): Promise<AuthorizationResponse> {
  // [^authorize.outcome.1]
  const description = errorDescription
    ? sanitizeErrorDescription(errorDescription)
    : undefined;
  const parameters = { error, error_description: description, state };
  if (responseMode) {
    return responseMode.respond(redirectUri, parameters);
  }
  return plainQueryResponse(redirectUri, parameters, issuer);
}

export async function buildSuccessResponse(
  responseMode: AuthorizationResponseMode | undefined,
  redirectUri: string,
  code: string,
  state: string | undefined,
  issuer: string,
  extraParameters: Readonly<Record<string, string>> = {},
): Promise<AuthorizationResponse> {
  const parameters = { ...extraParameters, code, state };
  if (responseMode) {
    return responseMode.respond(redirectUri, parameters);
  }
  return plainQueryResponse(redirectUri, parameters, issuer);
}
