import { appendAuthorizationResponse, type AuthTransaction } from '../../core/index.js';
import { features } from '../../features/enabled.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { responseModesOf } from '../../features/feature.js';

export type AuthorizationResponseParameters = Record<string, string | undefined>;

export type AuthorizationResponse =
  | { method: 'redirect'; location: string }
  | { method: 'form_post'; action: string; fields: Record<string, string> };

export interface AuthorizationResponseMode {
  readonly name: string;
  respond(redirectUri: string, parameters: AuthorizationResponseParameters): Promise<AuthorizationResponse>;
}

export interface AuthorizationResponseModeHandler {
  readonly names: readonly string[];
  restore(deps: ProviderDependencies, input: { name: string; clientId: string; issuer: string }): AuthorizationResponseMode;
}

export type ResponseModeTransaction = AuthTransaction & { responseMode?: string };

export function restoreResponseMode(
  deps: ProviderDependencies,
  transaction: Pick<ResponseModeTransaction, 'clientId' | 'responseMode'>,
): AuthorizationResponseMode | undefined {
  const name = transaction.responseMode;
  if (name === undefined) return undefined;
  const handler = responseModesOf(features).find((candidate) => candidate.names.includes(name));
  if (handler === undefined) {
    throw new Error(`No enabled feature answers in the response mode "${name}"`);
  }
  return handler.restore(deps, { name, clientId: transaction.clientId, issuer: deps.config.issuer });
}

export function plainQueryResponse(
  redirectUri: string,
  parameters: AuthorizationResponseParameters,
  issuer: string,
): AuthorizationResponse {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(parameters)) {
    if (value) query.set(name, value);
  }
  query.set('iss', issuer);
  return { method: 'redirect', location: appendAuthorizationResponse(redirectUri, query) };
}
