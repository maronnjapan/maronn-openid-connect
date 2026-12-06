import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { ledgerSidebar } from './sidebar.mjs';

// 台帳は、ライブラリのドキュメント（docs/library-document、GitHub Pages）とは別のサイトで、
// Cloudflare Workers のホストの根に置く（wrangler.jsonc）。ほかの場所の下に置くときは BASE_PATH で渡す。
const base = process.env.BASE_PATH || '/';

/** @type {import('astro').AstroUserConfig} */
export default defineConfig({
  base,
  integrations: [
    starlight({
      title: '対応の台帳',
      description:
        'Maronn OpenID Connect の OP に加えた対応ごとに、何をしたか、なぜ、どう実装したかを残し、ケースごとに、根拠の条文と人の合意を残す台帳。',
      // 記録は日本語で書く。UI の言葉と検索（Pagefind）の語の切り方も日本語にする。
      defaultLocale: 'root',
      locales: { root: { label: '日本語', lang: 'ja' } },
      // 記録のページでは、題の下に状態と合意を出す。対応の記録には、そのケースの一覧も出す。
      components: { PageTitle: './src/components/PageTitle.astro' },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/maronnjapan/maronn-openid-connect',
        },
      ],
      sidebar: [
        { label: '台帳の読み方', slug: 'index' },
        // 対応ごとの組は台帳のディレクトリから作るので、対応を足してもここは書き換えない（sidebar.mjs）。
        { label: '対応', items: ledgerSidebar() },
        {
          label: '関連するサイト',
          items: [
            { label: 'ライブラリのドキュメント', link: 'https://maronnjapan.github.io/maronn-openid-connect/' },
            // 生成される OP の地図（apps/map）。デプロイ先の URL を環境変数 MAP_URL（Ledger ワークフローでは
            // リポジトリ変数 MAP_URL）で渡したときだけ出す。
            ...(process.env.MAP_URL ? [{ label: 'Provider Map', link: process.env.MAP_URL }] : []),
          ],
        },
      ],
    }),
  ],
});
