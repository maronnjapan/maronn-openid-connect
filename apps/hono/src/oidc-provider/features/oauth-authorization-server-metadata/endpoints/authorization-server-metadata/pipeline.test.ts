import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../../../test-support/context.js';
import { providerApp } from '../../../../../test-support/screens.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';

const METADATA_PATH = '/.well-known/oauth-authorization-server';
const DISCOVERY_PATH = '/.well-known/openid-configuration';

describe('authorizationServerMetadataRoute', () => {
  // RFC 8414 §3.2: a 200 JSON document; RFC 9111 §5.2: cacheable like the discovery document.
  it('should answer 200 with the metadata as JSON cacheable for 3600 seconds', async () => {
    const app = await providerApp(createEmptyDatabase());

    const response = await app.request(requestTo(METADATA_PATH));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
  });

  // RFC 8414 §2: OIDC Discovery members may be used as well, so the document is the discovery one.
  it('should answer the same document as the discovery endpoint', async () => {
    const app = await providerApp(createEmptyDatabase());

    const metadata = await app.request(requestTo(METADATA_PATH));
    const discovery = await app.request(requestTo(DISCOVERY_PATH));

    expect(await metadata.json()).toEqual(await discovery.json());
  });

  // RFC 8414 §3.3: the issuer is identical to the issuer the client built the URL from.
  it('should carry the configured issuer as it is', async () => {
    const app = await providerApp(createEmptyDatabase());

    const response = await app.request(requestTo(METADATA_PATH));

    expect((await response.json()).issuer).toBe('https://op.example.com');
  });

  // RFC 8414 §3.2 / OIDC Discovery 1.0 §4.2: claims with zero elements MUST be omitted, in both documents.
  it('should leave out a member of zero elements, as the discovery document does', async () => {
    const app = await providerApp(createEmptyDatabase(), {
      config: { requestObjectSigningAlgValuesSupported: [], allowUnsignedRequestObject: false },
    });

    const metadata = await (await app.request(requestTo(METADATA_PATH))).json();
    const discovery = await (await app.request(requestTo(DISCOVERY_PATH))).json();

    expect(metadata).not.toHaveProperty('request_object_signing_alg_values_supported');
    expect(metadata).toEqual(discovery);
  });

  // RFC 8414 §3.3: a terminating "/" of the issuer is kept in the issuer member.
  it('should keep a terminating slash of the configured issuer', async () => {
    const app = await providerApp(createEmptyDatabase(), { config: { issuer: 'https://op.example.com/' } });

    const response = await app.request(requestTo(METADATA_PATH));

    expect(response.status).toBe(200);
    expect((await response.json()).issuer).toBe('https://op.example.com/');
  });

  // RFC 8414 §3 places the metadata of https://example.com/tenant1 at
  // /.well-known/oauth-authorization-server/tenant1. The generated routes do
  // not support an issuer with a path, so that location is not served, as
  // /tenant1/token and /tenant1/.well-known/openid-configuration are not.
  it('should not serve the location an issuer with a path would use, as no other endpoint does', async () => {
    const app = await providerApp(createEmptyDatabase(), { config: { issuer: 'https://example.com/tenant1' } });

    const pathInserted = await app.request(requestTo(`${METADATA_PATH}/tenant1`));
    const originRoot = await app.request(requestTo(METADATA_PATH));

    expect(pathInserted.status).toBe(404);
    expect(originRoot.status).toBe(200);
  });

  it('should answer a method other than GET with 405 and the allowed methods', async () => {
    const app = await providerApp(createEmptyDatabase());

    const response = await app.request(requestTo(METADATA_PATH, { method: 'POST' }));

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET');
  });
});
