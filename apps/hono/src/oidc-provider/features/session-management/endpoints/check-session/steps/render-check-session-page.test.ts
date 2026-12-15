import { describe, expect, it } from 'vitest';
import { CHECK_SESSION_PAGE_HTML } from '../../../check-session-iframe.js';
import { renderCheckSessionPage } from './render-check-session-page.js';

describe('renderCheckSessionPage', () => {
  // OpenID Connect Session Management 1.0 §3.2: the page holds the script and nothing that changes per request.
  it('should return the page of the check_session_iframe', () => {
    expect(renderCheckSessionPage()).toBe(CHECK_SESSION_PAGE_HTML);
  });
});
