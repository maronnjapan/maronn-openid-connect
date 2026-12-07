import { describe, expect, it, vi } from 'vitest';
import { tokenExchangeConfig } from './config.js';

describe('tokenExchangeConfig', () => {
  // Fail safe: an exchange that names an audience or resource is refused until the targets are listed.
  it('should allow no audience or resource target by default', () => {
    expect(tokenExchangeConfig).toEqual({ allowedTargets: [] });
  });

  // Kept on globalThis: a copy of the module loaded again (the module layers
  // of Next.js, dev-mode reloads) reads the settings the app set where it
  // starts.
  it('should give a copy of the module loaded again the same settings', async () => {
    const loaded = await import('./config.js');
    vi.resetModules();

    const reloaded = await import('./config.js');

    expect(reloaded).not.toBe(loaded);
    expect(reloaded.tokenExchangeConfig).toBe(tokenExchangeConfig);
  });
});
