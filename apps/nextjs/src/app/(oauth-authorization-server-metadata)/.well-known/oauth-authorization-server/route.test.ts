import { describe, expect, it } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context';
import { GET as discoveryGet } from '../../../.well-known/openid-configuration/route';
import { GET, OPTIONS } from './route';

const METADATA_URL = `${TEST_ISSUER}/.well-known/oauth-authorization-server`;

describe('GET /.well-known/oauth-authorization-server', () => {
  // RFC 8414 §3.2: a 200 JSON document; RFC 9111 §5.2: cacheable like the discovery document.
  it('should answer 200 with the metadata as JSON cacheable for 3600 seconds', async () => {
    const response = await GET(new Request(METADATA_URL));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
  });

  // RFC 8414 §2: OIDC Discovery members may be used as well, so the document is the discovery one.
  it('should answer the same document as the discovery endpoint', async () => {
    const metadata = await GET(new Request(METADATA_URL));
    const discovery = await discoveryGet(new Request(`${TEST_ISSUER}/.well-known/openid-configuration`));

    expect(await metadata.json()).toEqual(await discovery.json());
  });

  // RFC 8414 §3: a public document, readable from every origin.
  it('should allow every origin', async () => {
    const response = await GET(new Request(METADATA_URL, { headers: { Origin: 'https://other.example.com' } }));

    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('OPTIONS /.well-known/oauth-authorization-server', () => {
  it('should answer a preflight from any origin with 204', async () => {
    const response = await OPTIONS(
      new Request(METADATA_URL, {
        method: 'OPTIONS',
        headers: { Origin: 'https://other.example.com', 'Access-Control-Request-Method': 'GET' },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
