import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { sidebarOf } from './navigation.mjs';

// BASE_PATH='' for Cloudflare Pages (root deployment)
// BASE_PATH is unset for GitHub Pages (defaults to repo name as subpath)
const base =
  process.env.BASE_PATH !== undefined
    ? process.env.BASE_PATH
    : '/maronn-openid-connect';

/** @type {import('astro').AstroUserConfig} */
export default defineConfig({
  site: 'https://maronnjapan.github.io',
  base,
  redirects: {
    '/experimental/par/': `${base}/guides/par/`,
    '/experimental/jarm/': `${base}/guides/jarm/`,
    '/experimental/jwt-introspection-response/': `${base}/guides/jwt-introspection-response/`,
    '/experimental/dynamic-client-registration/': `${base}/guides/dynamic-client-registration/`,
    '/experimental/ciba/': `${base}/guides/ciba/`,
    '/experimental/rp-initiated-logout/': `${base}/guides/rp-initiated-logout/`,
  },
  integrations: [
    starlight({
      title: 'Maronn OpenID Connect',
      description:
        'Lightweight OpenID Connect / OAuth 2.1 provider library for rapidly verifying specs in PoC.',
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/maronnjapan/maronn-openid-connect',
        },
      ],
      // 各ページの <head> に、同じページの Markdown の URL を足す（src/route-data.ts）。
      routeMiddleware: './src/route-data.ts',
      // ページの並びは navigation.mjs にある。AI 向けの目次（/llms.txt）も同じ並びを使う。
      // 生成される OP の地図（apps/map）と対応の台帳（apps/ledger）は別のアプリで、Cloudflare Workers に置く。
      // デプロイ先の URL を環境変数 MAP_URL と LEDGER_URL（Deploy Docs ではリポジトリ変数）で渡したときだけ、
      // 「補助ツール」にリンクを出す。台帳はライブラリの使い方ではないので、このサイトには載せない。
      sidebar: sidebarOf({
        補助ツール: [
          ...(process.env.MAP_URL ? [{ label: 'Provider Map', link: process.env.MAP_URL }] : []),
          ...(process.env.LEDGER_URL ? [{ label: '対応の台帳', link: process.env.LEDGER_URL }] : []),
        ],
      }),
    }),
  ],
});
