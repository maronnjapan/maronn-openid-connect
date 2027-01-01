import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { istanbul } from './istanbul.js';
import { values } from './values.js';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const packages = fileURLToPath(new URL('../', import.meta.url));
const shims = fileURLToPath(new URL('./src/shims/', import.meta.url));
/** The roots of the function catalog: what is counted, and whose statements' values are noted. */
const roots = ['apps/hono/src/oidc-provider', 'apps/hono/src/web', 'packages/experimental/src', 'packages/google-login/src'];

// One ES module, dist/live-op.js, that runs on Cloudflare Workers (apps/map/worker) and in Node alike: the server
// app of apps/hono and everything it imports (core included: it sits in apps/hono/src/oidc-provider/core/), the
// workspace packages from their sources (as apps/hono's tests load them), counted by Istanbul in the order things run
// (src/recorder.ts), with what its statements come to noted beside (values.ts). The few Node modules the OP imports for Google sign-in are replaced by shims that refuse:
// the live OP is configured without a Google client, as apps/hono is without GOOGLE_CLIENT_ID.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@maronn-openid-connect\/experimental\/(.+)$/, replacement: `${packages}experimental/src/$1/index.ts` },
      { find: /^@maronn-openid-connect\/google-login$/, replacement: `${packages}google-login/src/index.ts` },
      { find: /^@maronn-openid-connect\/google-login\/sign-in$/, replacement: `${packages}google-login/src/sign-in.ts` },
      { find: /^google-auth-library$/, replacement: `${shims}google-auth-library.ts` },
      { find: /^node:crypto$/, replacement: `${shims}node-crypto.ts` },
    ],
  },
  plugins: [
    istanbul({ repository, roots }),
    // After istanbul: it wraps the statements that one counted (values.ts).
    values({ repository, roots }),
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    // Not false: from Vite 8.4, a build without source maps transforms TypeScript without a map, and the istanbul plugin needs
    // that map (getCombinedSourcemap) to take the counters back to the lines of the source. 'hidden' writes the maps beside
    // the bundle without pointing the bundle at them; no host loads them.
    sourcemap: 'hidden',
    // Workers and Node load it as it is: no minification, so a stack trace names the functions.
    minify: false,
    lib: {
      // live-op.js for every host; node.js, the Node host (node:http), imports it.
      entry: { 'live-op': fileURLToPath(new URL('./src/index.ts', import.meta.url)), node: fileURLToPath(new URL('./src/node.ts', import.meta.url)) },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
    rollupOptions: {
      external: [/^node:/],
      // node.js imports live-op.js as it is, so Workers load one module with no chunk beside it.
      output: { chunkFileNames: 'op.js' },
    },
  },
});
