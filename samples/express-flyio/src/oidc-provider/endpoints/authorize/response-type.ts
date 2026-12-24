import { responseTypeIncludes, type AuthorizationResponseType, type AuthTransaction, type SessionInfo } from '../../core/index.js';
import type { ProviderConfig } from '../../config.js';
import { features } from '../../features/enabled.js';
import { responseTypesOf, type AuthorizationResponseExtras } from '../../features/feature.js';
import type { ProviderDependencies } from '../../dependencies.js';
import type { AuthorizationOutcome } from './outcome.js';
import type { AuthorizationResponseMode } from './response-mode.js';

export interface AuthorizationResponseInput {
  transactionId: string;
  transaction: AuthTransaction;
  session: SessionInfo;
  issuer: string;
  responseMode: AuthorizationResponseMode | undefined;
  sid: string | undefined;
  extras: AuthorizationResponseExtras;
}

export interface AuthorizationResponseTypeHandler {
  readonly names: readonly AuthorizationResponseType[];
  respond(deps: ProviderDependencies, input: AuthorizationResponseInput): Promise<AuthorizationOutcome>;
}

export function supportedResponseTypes(
  config: Pick<ProviderConfig, 'requireSenderConstrainedAccessTokens'>,
): AuthorizationResponseType[] {
  const answered: AuthorizationResponseType[] = ['code', ...responseTypesOf(features).flatMap((handler) => handler.names)];
  if (!config.requireSenderConstrainedAccessTokens) return answered;
  return answered.filter((responseType) => !responseTypeIncludes(responseType, 'token'));
}

export function responseTypeHandlerOf(responseType: string): AuthorizationResponseTypeHandler | undefined {
  return responseTypesOf(features).find((handler) => (handler.names as readonly string[]).includes(responseType));
}
