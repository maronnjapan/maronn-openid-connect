import { describe, expect, it } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../../../test-support/context';
import { edge } from '../../../../provider';
import { deviceRoute } from './pages';

describe('deviceRoute', () => {
  // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field.
  it('should show the code entry form with the code of the query', async () => {
    const { deps } = await providerDependencies();
    const response = await deviceRoute.handlers.GET({ request: providerRequestTo('/device?user_code=BCDF-GHJK'), deps, edge });

    expect([response.status, response.cookies]).toEqual([200, []]);
    expect(response.body).toContain('value="BCDF-GHJK"');
  });
});
