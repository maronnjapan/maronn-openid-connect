import { describe, expect, it } from 'vitest';
import { respondDiscovery } from './respond.js';

describe('respondDiscovery', () => {
  // RFC 8414 §3.2: the metadata document is JSON.
  it('should describe a 200 response with the metadata as its JSON body', () => {
    const response = respondDiscovery({ issuer: 'https://op.example.com' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ issuer: 'https://op.example.com' });
    expect(response.text).toBeUndefined();
  });

  // RFC 9111 §5.2: cacheable for one hour, like the JWKS.
  it('should mark the document cacheable for 3600 seconds', () => {
    const response = respondDiscovery({ issuer: 'https://op.example.com' });

    expect(response.headers).toEqual({ 'Cache-Control': 'public, max-age=3600' });
  });
});
