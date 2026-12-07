import { describe, expect, it, vi } from 'vitest';
import { deviceAuthorizationConfig } from './config';

describe('deviceAuthorizationConfig', () => {
  // Kept on globalThis: a copy of the module loaded again (the module layers
  // of Next.js, dev-mode reloads) reads the settings the app set where it
  // starts.
  it('should give a copy of the module loaded again the same settings', async () => {
    const loaded = await import('./config');
    vi.resetModules();

    const reloaded = await import('./config');

    expect(reloaded).not.toBe(loaded);
    expect(reloaded.deviceAuthorizationConfig).toBe(deviceAuthorizationConfig);
  });
});
