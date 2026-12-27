import { responseTypeIncludes, type AuthorizationResponseType, type AuthTransaction } from '../../core';
import type { ProviderConfig } from '../../config';
import { features } from '../../features/enabled';
import { responseTypesOf, type AuthorizationResponseExtras } from '../../features/feature';
import type { ProviderDependencies } from '../../dependencies';
import type { ProviderSession } from '../../session';
import type { AuthorizationOutcome } from './outcome';
import type { AuthorizationResponseMode } from './response-mode';

export interface AuthorizationResponseInput {
  transactionId: string;
  transaction: AuthTransaction;
  session: ProviderSession;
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
