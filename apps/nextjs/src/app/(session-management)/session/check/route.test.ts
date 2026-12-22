import { describe, expect, it } from 'vitest';
import { CHECK_SESSION_PAGE_HTML } from '../../../_oidc-provider/features/session-management/check-session-iframe';
import { requestTo } from '../../../../test-support/context';
import { GET } from './route';

describe('GET /session/check', () => {
  // OpenID Connect Session Management 1.0 §3.2: the RP embeds the page in a hidden iframe.
  it('should answer the page of the check_session_iframe, which any site may frame and no cache may keep', async () => {
    const response = await GET(requestTo('/session/check'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Frame-Options')).toBeNull();
    expect(response.headers.get('Content-Security-Policy')).toBeNull();
    expect(await response.text()).toBe(CHECK_SESSION_PAGE_HTML);
  });
});
