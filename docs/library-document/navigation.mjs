/**
 * ドキュメントのページの並び。
 *
 * サイドバー（astro.config.mjs）と、AI 向けの目次（src/pages/llms.txt.ts）が、同じ並びを使う。
 * ページを足したときは、ここに 1 行足す。`directory` の組は、そのディレクトリのページを frontmatter の
 * `sidebar.order` の順に並べるので、ページを足しても書き換えなくてよい。
 */

/**
 * @typedef {{ label: string, slug: string }} NavigationPage ページ 1 つ。`slug` はページの URL のパス。
 * @typedef {{ label: string, summary: string, items?: NavigationPage[], directory?: string, collapsed?: boolean }} NavigationGroup
 *   ページの組。`items` に並べるか、`directory` でディレクトリの全ページを指す。`summary` は llms.txt に出す。
 */

/** @type {NavigationGroup[]} */
export const navigation = [
  {
    label: 'はじめに',
    summary: 'このライブラリが何で、何のためにあるかと、OP を動かすまでの手順。',
    items: [
      { label: 'コンセプト', slug: 'introduction' },
      { label: 'セットアップ', slug: 'quick-start' },
    ],
  },
  {
    label: '生成されるコード',
    summary: 'CLI の使い方、生成されるファイル、処理を足す・変える方法。',
    items: [
      { label: 'CLI の使い方', slug: 'guides/cli' },
      { label: '処理を足す・変える', slug: 'guides/customize' },
      { label: 'ログイン方式と多要素認証', slug: 'guides/login-methods' },
      { label: 'core を読む・変える', slug: 'guides/core' },
      { label: '実装している機能', slug: 'reference/features' },
    ],
  },
  {
    label: 'エンドポイント',
    summary: '生成される OP の各エンドポイントが何をするかと、処理を分けたステップの一覧。ステップの定義から自動で作っている。',
    directory: 'endpoints',
    collapsed: true,
  },
  {
    label: '機能ごとの使い方',
    summary: '--enable で加える機能と FAPI 2.0 の設定の、有効にする方法と設定。',
    collapsed: true,
    items: [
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
    // Experimental 機能は安定した機能と混ぜず、独立した組にまとめる。
    label: 'Experimental',
    summary: '互換性を保証しない試験的な機能。別のパッケージ @maronn-openid-connect/experimental が提供する。',
    collapsed: true,
    items: [
      { label: 'Experimental 機能とは', slug: 'experimental' },
      { label: 'Token Exchange (RFC 8693)', slug: 'experimental/token-exchange' },
      { label: 'Device Authorization Grant (RFC 8628)', slug: 'experimental/device-authorization-grant' },
      { label: 'Cross-App Access / ID-JAG', slug: 'experimental/id-jag' },
      { label: 'Workload Authorization Grant (draft-02)', slug: 'experimental/wag-draft-02' },
    ],
  },
  {
    label: '仕様の解説',
    summary: 'この OP の動きに沿った、OAuth と OpenID Connect の仕様の解説。',
    collapsed: true,
    items: [
      { label: 'Authorization Code Flow', slug: 'concepts/authorization-code-flow' },
      { label: 'Client Credentials Grant', slug: 'concepts/client-credentials' },
      { label: 'PKCE', slug: 'concepts/pkce' },
      { label: 'ID Token', slug: 'concepts/id-token' },
    ],
  },
  {
    label: '補助ツール',
    summary: '生成される OP の処理を理解するための道具と、このドキュメントを AI に読ませる方法。',
    items: [
      { label: '理解を助けるツール', slug: 'tools' },
      { label: 'AI に読ませる', slug: 'ai' },
    ],
  },
];

/**
 * Starlight のサイドバーの設定を返す。
 *
 * `links` は、組の名前ごとに、その組の末尾に足す外部リンクである。地図（apps/map）と対応の台帳（apps/ledger）は
 * 別のアプリなので、デプロイ先の URL を環境変数で受け取ったときだけリンクを出す（astro.config.mjs）。
 *
 * @param {Record<string, { label: string, link: string }[]>} [links]
 */
export function sidebarOf(links = {}) {
  return navigation.map((group) => {
    const extra = links[group.label] ?? [];
    if (group.directory) {
      return { label: group.label, collapsed: group.collapsed ?? false, items: [{ autogenerate: { directory: group.directory } }] };
    }
    return { label: group.label, collapsed: group.collapsed ?? false, items: [...(group.items ?? []), ...extra] };
  });
}
