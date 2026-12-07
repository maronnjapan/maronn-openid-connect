import { describe, expect, it, vi } from 'vitest';
import { jarmConfig } from './config.js';

describe('jarmConfig', () => {
  // Kept on globalThis: a copy of the module loaded again (the module layers
  // of Next.js, dev-mode reloads) reads the settings the app set where it
  // starts.
  it('should give a copy of the module loaded again the same settings', async () => {
    const loaded = await import('./config.js');
    vi.resetModules();

    const reloaded = await import('./config.js');

    expect(reloaded).not.toBe(loaded);
    expect(reloaded.jarmConfig).toBe(jarmConfig);
  });
});
