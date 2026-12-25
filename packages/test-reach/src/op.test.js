import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { meets, sourcePathOf, spansOf, startReach } from './op.js';
import { decodeSourceMap, encodeMappings } from './source-map.js';

describe('sourcePathOf', () => {
  const root = '/repo';

  it('should read file URLs, Turbopack project paths and relative paths', () => {
    expect(sourcePathOf('file:///repo/apps/hono/src/a.ts', root, '/repo/apps/hono/src/a.ts')).toBe('/repo/apps/hono/src/a.ts');
    expect(sourcePathOf('turbopack:///[project]/apps/nextjs/src/app/token/route.ts', root, '/x.js')).toBe('/repo/apps/nextjs/src/app/token/route.ts');
    expect(sourcePathOf('../../../../../apps/nextjs/src/app/%28par%29/par/route.ts', root, '/repo/apps/nextjs/.next/server/chunks/a.js'))
      .toBe('/repo/apps/nextjs/src/app/(par)/par/route.ts');
    expect(sourcePathOf('webpack://next/x.js', root, '/x.js')).toBeUndefined();
  });
});

describe('spansOf and meets', () => {
  it('should find the generated ranges of the kept sources and the functions that meet them', () => {
    // Line 1: columns 0-9 map to source 0, columns 10- to source 1; line 2 to source 0.
    const map = decodeSourceMap({ sources: ['a.ts', 'b.ts'], mappings: encodeMappings([[[0, 0, 0, 0], [10, 1, 0, 0]], [[0, 0, 1, 0]]]) });
    const spans = spansOf(map, [0, 20, 40], (source) => source === 0);
    expect(spans).toEqual([[0, 10], [20, 40]]);
    expect([meets(spans, { startOffset: 5, endOffset: 8 }), meets(spans, { startOffset: 10, endOffset: 20 }), meets(spans, { startOffset: 15, endOffset: 25 })])
      .toEqual([true, false, true]);
  });
});

describe('startReach', () => {
  it('should start nothing without MARONN_REACH=1', async () => {
    expect(await startReach({ env: { MARONN_REACH_PORT: '1' } })).toBeUndefined();
  });

  it('should answer /reset and /collect on its control port, and nothing else', async () => {
    const port = await new Promise((resolve) => {
      const probe = createServer().listen(0, '127.0.0.1', () => {
        const address = probe.address();
        probe.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
      });
    });
    const reach = await startReach({ target: 'unit', role: 'main', env: { MARONN_REACH: '1', MARONN_REACH_PORT: String(port) } });
    try {
      const reset = await fetch(`http://127.0.0.1:${port}/reset`, { method: 'POST' });
      const collect = await fetch(`http://127.0.0.1:${port}/collect`, { method: 'POST' });
      const other = await fetch(`http://127.0.0.1:${port}/collect`);
      expect([reset.status, await reset.json()]).toEqual([200, { target: 'unit', role: 'main' }]);
      expect(collect.status).toBe(200);
      expect(await collect.json()).toMatchObject({ target: 'unit', role: 'main', functions: expect.any(Array) });
      expect(other.status).toBe(404);
    } finally {
      await reach?.close();
    }
  });
});
