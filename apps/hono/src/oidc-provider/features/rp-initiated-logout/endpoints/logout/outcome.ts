import type { LogoutRequestError } from '../../decision.js';

export type LogoutOutcome =
  | { kind: 'invalid_confirmation' }
  | { kind: 'confirmation'; csrfToken: string; cookies: string[]; error?: LogoutRequestError }
  | { kind: 'redirect'; location: string; cookies: string[]; frontchannelLogoutUris: string[] }
  | { kind: 'completed'; cookies: string[]; frontchannelLogoutUris: string[] };

export interface EndSessionParameter {
  name: string;
  value: string;
}

export interface EndSessionRequestInput {
  cookie: string | null;
  parameters: readonly EndSessionParameter[];
}

export interface LogoutApprovalInput {
  cookie: string | null;
  csrfToken: string;
}
