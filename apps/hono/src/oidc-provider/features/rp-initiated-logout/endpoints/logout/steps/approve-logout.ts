import { buildClearedLogoutConfirmationCookie, parseLogoutConfirmation } from '../../../cookies.js';
import { buildClearedSessionCookie, parseSessionId } from '../../../../../cookies.js';
import type { LogoutApprovalInput, LogoutOutcome } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import { endBrowserSession } from '../../../../../session-end.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'approve-logout',
  endpoint: 'logout',
  feature: 'rp-initiated-logout',
  kind: 'persist',
  label: '確認済み: セッションを終える',
  spec: 'RP-Initiated Logout 1.0 §2',
  function: 'approveLogout',
  consumes: ['input', 'confirmation'],
  produces: [],
  removable: false,
});

export async function approveLogout(
  deps: Pick<
    ProviderDependencies,
    'browserSessionStore' | 'config' | 'clientResolver' | 'idTokenSigningKeys' | 'outboundFetch'
  >,
  input: LogoutApprovalInput,
): Promise<LogoutOutcome> {
  const csrfToken = input.csrfToken;

  const confirmation = parseLogoutConfirmation(input.cookie);
  if (confirmation === null || csrfToken === '' || confirmation.csrfSecret !== csrfToken) {
    // [^rp-initiated-logout.logout.approve-logout.1]
    return { kind: 'invalid_confirmation' };
  }

  // [^rp-initiated-logout.logout.approve-logout.2]
  const ended = await endBrowserSession(deps, parseSessionId(input.cookie));
  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie(), ...ended.cookies];
  if (confirmation.redirectTo !== null) {
    return { kind: 'redirect', location: confirmation.redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
  }
  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
}
