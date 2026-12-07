import { describe, expect, it, vi } from 'vitest';
import { parConfig } from './config.js';

describe('parConfig', () => {
  // RFC 9126 §2.2: a request_uri lifetime inside the recommended 5-600 seconds;
  // RFC 9126 §5: PAR is offered, not required.
  it('should set a request_uri lifetime of 60 seconds without requiring pushed requests', () => {
    expect(parConfig).toEqual({ expiresInSeconds: 60, requirePushedAuthorizationRequests: false });
  });

  // Kept on globalThis: a copy of the module loaded again (the module layers
  // of Next.js, dev-mode reloads) reads the settings the app set where it
  // starts.
  it('should give a copy of the module loaded again the same settings', async () => {
    const loaded = await import('./config.js');
    vi.resetModules();

    const reloaded = await import('./config.js');

    expect(reloaded).not.toBe(loaded);
    expect(reloaded.parConfig).toBe(parConfig);
  });
});
