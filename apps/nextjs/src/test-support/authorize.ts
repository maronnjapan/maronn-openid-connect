/**
 * Authorization responses for the tests of the response modes.
 */
import { vi } from 'vitest';
import type {
  AuthorizationResponse,
  AuthorizationResponseMode,
  AuthorizationResponseParameters,
} from '../app/_oidc-provider/endpoints/authorize/response-mode';

/** The location of a redirect authorization response. */
export function locationOf(response: AuthorizationResponse): string {
  return (response as { location: string }).location;
}

/** The redirect a response mode answered with, as the location the outcome would carry. */
export const RECORDED_RESPONSE = {
  method: 'redirect',
  location: 'https://rp.example.com/callback?response=recorded',
} as const;

/** A response mode that answers with a fixed redirect and records the parameters it was asked to carry. */
export function recordingResponseMode(name = 'test.mode') {
  const respond = vi.fn(
    async (_redirectUri: string, _parameters: AuthorizationResponseParameters): Promise<AuthorizationResponse> =>
      RECORDED_RESPONSE,
  );
  const responseMode: AuthorizationResponseMode = { name, respond };
  return { responseMode, respond };
}
