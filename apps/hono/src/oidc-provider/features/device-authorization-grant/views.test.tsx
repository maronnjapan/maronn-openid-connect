/** @jsxImportSource hono/jsx */
import { describe, expect, it } from 'vitest';
import { htmlOf } from '../../../test-support/extensions.js';
import { deviceViews } from './views.js';

describe('deviceViews', () => {
  describe('Default views', () => {
    // RFC 8628 §3.3.1: the user_code of verification_uri_complete is untrusted input.
    it('should render the code entry form with the pre-filled user_code escaped', async () => {
      const views = deviceViews({});

      const html = await htmlOf(<views.deviceVerificationPage userCode={'"><script>x</script>'} />);

      expect(html).toContain('<form method="post" action="/device">');
      expect(html).toContain('value="&quot;&gt;&lt;script&gt;x&lt;/script&gt;"');
      expect(html).not.toContain('<script>');
    });

    // RFC 8628 §5.4: the user_code is repeated so the End-User can compare it with the device.
    it('should render the approval screen with the user_code, the client, the scopes and both decisions', async () => {
      const views = deviceViews({});

      const html = await htmlOf(
        <views.deviceApprovalPage userCode="BCDF-GHJK" csrfToken="csrf-1" clientId="tv-app" scopes={['openid', 'email']} />,
      );

      expect(html).toContain('Confirm that your device is showing this code: <strong>BCDF-GHJK</strong>');
      expect(html).toContain('Client <strong>tv-app</strong>');
      expect(html).toContain('<ul><li>openid</li><li>email</li></ul>');
      expect(html).toContain('<button type="submit" name="decision" value="approve">Approve</button>');
      expect(html).toContain('<button type="submit" name="decision" value="deny">Deny</button>');
    });

    it('should render the completed screen for a denial', async () => {
      const views = deviceViews({});

      const html = await htmlOf(<views.deviceCompletedPage approved={false} clientId="tv-app" />);

      expect(html).toContain('<p>You denied <strong>tv-app</strong>.</p>');
    });
  });

  it('should use a view the app replaced and the defaults for the others', async () => {
    const views = deviceViews({ deviceCompletedPage: () => <p>custom completed</p> });

    expect(await htmlOf(<views.deviceCompletedPage approved={true} clientId="tv-app" />)).toBe(
      '<p>custom completed</p>',
    );
    expect(await htmlOf(<views.deviceVerificationPage />)).toContain('<h1>Device Activation</h1>');
  });
});
