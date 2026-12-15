import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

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
      sidebar: [
        {
          label: 'Getting Started',
          items: [
            { label: 'Introduction', slug: 'introduction' },
            { label: 'Quick Start', slug: 'quick-start' },
          ],
        },
        {
          label: 'Concepts',
          items: [
            {
              label: 'Authorization Code Flow',
              slug: 'concepts/authorization-code-flow',
            },
            { label: 'Client Credentials Grant', slug: 'concepts/client-credentials' },
            { label: 'PKCE', slug: 'concepts/pkce' },
            { label: 'ID Token', slug: 'concepts/id-token' },
          ],
        },
        {
          label: 'Guides',
          items: [
            { label: 'CLI Guide', slug: 'guides/cli' },
            { label: 'Using core', slug: 'guides/core' },
            { label: 'Google ログイン（拡張）', slug: 'guides/google-login' },
            { label: 'DPoP（拡張）', slug: 'guides/dpop' },
            { label: 'mTLS（拡張）', slug: 'guides/mtls' },
            { label: 'PAR (RFC 9126)', slug: 'guides/par' },
            { label: 'JARM', slug: 'guides/jarm' },
            { label: 'JWT 形式の照会応答 (RFC 9701)', slug: 'guides/jwt-introspection-response' },
            { label: '動的クライアント登録 (RFC 7591)', slug: 'guides/dynamic-client-registration' },
            { label: 'CIBA Core 1.0', slug: 'guides/ciba' },
            { label: 'RP-Initiated Logout', slug: 'guides/rp-initiated-logout' },
            { label: 'Back-Channel Logout', slug: 'guides/backchannel-logout' },
            { label: 'Front-Channel Logout', slug: 'guides/frontchannel-logout' },
            { label: 'Session Management', slug: 'guides/session-management' },
            { label: 'FAPI 2.0 Security Profile の設定', slug: 'guides/fapi-2-0' },
          ],
        },
        {
          label: 'Reference',
          items: [
            { label: 'Features', slug: 'reference/features' },
            // 生成される OP の地図（apps/map。Cloudflare Workers に置く）。デプロイ先の URL を
            // 環境変数 MAP_URL（Deploy Docs では リポジトリ変数 MAP_URL）で渡したときだけ出す。
            ...(process.env.MAP_URL ? [{ label: 'Provider Map', link: process.env.MAP_URL }] : []),
            // 対応の台帳（apps/ledger）。ライブラリの使い方ではないので、このサイトには載せず、別のアプリとして
            // Cloudflare Workers に置く。デプロイ先の URL を環境変数 LEDGER_URL（Deploy Docs ではリポジトリ変数
            // LEDGER_URL）で渡したときだけ、リンクを出す。
            ...(process.env.LEDGER_URL ? [{ label: '対応の台帳', link: process.env.LEDGER_URL }] : []),
          ],
        },
        // Experimental 機能は安定機能と混在させず、独立セクションにまとめる。
        {
          label: 'Experimental',
          items: [
            { label: 'Experimental機能とは', slug: 'experimental' },
            { label: 'Token Exchange (RFC 8693)', slug: 'experimental/token-exchange' },
            {
              label: 'Device Authorization Grant (RFC 8628)',
              slug: 'experimental/device-authorization-grant',
            },
            { label: 'Cross-App Access / ID-JAG', slug: 'experimental/id-jag' },
            {
              label: 'Workload Authorization Grant (draft-02)',
              slug: 'experimental/wag-draft-02',
            },
          ],
        },
      ],
    }),
  ],
});
