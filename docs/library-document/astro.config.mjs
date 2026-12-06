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
  integrations: [
    starlight({
      title: 'Maronn OpenID Connect',
      // 台帳の記録では、題の下に状態と合意を出す。
      components: { PageTitle: './src/components/PageTitle.astro' },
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
          ],
        },
        {
          label: 'Reference',
          items: [
            { label: 'Features', slug: 'reference/features' },
            // 生成される OP の地図（apps/map。Cloudflare Workers に置く）。デプロイ先の URL を
            // 環境変数 MAP_URL（Deploy Docs では リポジトリ変数 MAP_URL）で渡したときだけ出す。
            ...(process.env.MAP_URL ? [{ label: 'Provider Map', link: process.env.MAP_URL }] : []),
          ],
        },
        // 対応の台帳：ケースごとに、OP が何をするか・根拠・合意を残す。場面ごとに 1 ディレクトリ。
        // 場面を足したら、ここにも足す（足し忘れは .github/scripts/lint-ledger.mjs が落とす）。
        {
          label: '対応の台帳',
          items: [
            { label: '台帳の読み方', slug: 'ledger' },
            { label: '認可エンドポイント', items: [{ autogenerate: { directory: 'ledger/authorize' } }] },
            { label: 'トークンエンドポイント', items: [{ autogenerate: { directory: 'ledger/token' } }] },
            { label: 'クライアント認証', items: [{ autogenerate: { directory: 'ledger/client-authentication' } }] },
            { label: 'クライアントの登録', items: [{ autogenerate: { directory: 'ledger/client-registration' } }] },
            { label: 'クライアント証明書', items: [{ autogenerate: { directory: 'ledger/client-certificate' } }] },
            { label: 'ディスカバリ', items: [{ autogenerate: { directory: 'ledger/discovery' } }] },
          ],
        },
        // Experimental 機能は安定機能と混在させず、独立セクションにまとめる。
        {
          label: 'Experimental',
          items: [
            { label: 'Experimental機能とは', slug: 'experimental' },
            { label: 'PAR (RFC 9126)', slug: 'experimental/par' },
            { label: 'Token Exchange (RFC 8693)', slug: 'experimental/token-exchange' },
            { label: 'JARM', slug: 'experimental/jarm' },
            {
              label: 'Device Authorization Grant (RFC 8628)',
              slug: 'experimental/device-authorization-grant',
            },
            { label: 'Cross-App Access / ID-JAG', slug: 'experimental/id-jag' },
            {
              label: 'Dynamic Client Registration (RFC 7591)',
              slug: 'experimental/dynamic-client-registration',
            },
          ],
        },
      ],
    }),
  ],
});
