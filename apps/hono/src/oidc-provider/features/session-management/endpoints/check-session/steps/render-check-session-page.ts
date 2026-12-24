import { step } from '../../../../../endpoints/step.js';
import { CHECK_SESSION_PAGE_HTML } from '../../../check-session-iframe.js';

export const meta = step({
  id: 'render-check-session-page',
  endpoint: 'check-session',
  feature: 'session-management',
  kind: 'transform',
  label: 'check_session_iframe のページを返す',
  spec: 'OpenID Connect Session Management 1.0 §3.2',
  function: 'renderCheckSessionPage',
  consumes: [],
  produces: ['page'],
  removable: false,
});

export function renderCheckSessionPage(): string {
  return CHECK_SESSION_PAGE_HTML;
}
