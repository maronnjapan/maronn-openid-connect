/**
 * 台帳の記録が引く仕様の一覧。記録で書く名前（`OIDC Core 1.0`、`RFC 6749`）から、写しのファイルと、原文のページを引く。
 *
 * 記録は、仕様の定めを書くときに条文の原文を引き、引用の最後の行を `— OIDC Core 1.0 §6.3.3` で閉じる。
 * 台帳の検査（scripts/lint-ledger.mjs）は、その引用が写し（specs/）の名指した節に一字一句あるかを確かめる。
 * サイト（ledger-markdown.mjs）は、その行を、原文のページの同じ節へのリンクにする。
 *
 * RFC は番号から引けるので、ここには並べない（写しは `specs/rfc<番号>.txt`、原文は RFC Editor のページ）。
 * それ以外の仕様を引くときは、写しを specs/ に置き（specs/README.md）、ここに名前と写しと原文のページを足す。
 * どこからでも読めるように、Node の標準のモジュールも使わない。
 */

/** RFC 以外の仕様。file は specs/ の写し、page は原文のページ、section は節の番号からページ内の位置を作る。 */
export const SPECS = {
  'OIDC Core 1.0': {
    file: 'openid-connect-core-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-core-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'OIDC Discovery 1.0': {
    file: 'openid-connect-discovery-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-discovery-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'OIDC RP-Initiated Logout 1.0': {
    file: 'openid-connect-rpinitiated-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-rpinitiated-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'OIDC Session Management 1.0': {
    file: 'openid-connect-session-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-session-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'OIDC Front-Channel Logout 1.0': {
    file: 'openid-connect-frontchannel-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-frontchannel-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'OIDC Back-Channel Logout 1.0': {
    file: 'openid-connect-backchannel-1_0.txt',
    page: 'https://openid.net/specs/openid-connect-backchannel-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  JARM: {
    file: 'oauth-v2-jarm.txt',
    page: 'https://openid.net/specs/oauth-v2-jarm.html',
    section: (number) => (/^[A-Z]/.test(number) ? `appendix-${number}` : `section-${number}`),
  },
  'FAPI 1.0 Advanced': {
    file: 'openid-financial-api-part-2-1_0.txt',
    page: 'https://openid.net/specs/openid-financial-api-part-2-1_0.html',
    section: (number) => `rfc.section.${number}`,
  },
  'FAPI 2.0 Security Profile': {
    file: 'fapi-security-profile-2_0-final.md',
    page: 'https://openid.net/specs/fapi-security-profile-2_0-final.html',
    section: (number) => (/^[A-Z]/.test(number) ? `appendix-${number}` : `section-${number}`),
  },
  'FAPI 2.0 Message Signing': {
    file: 'fapi-message-signing-2_0-final.md',
    page: 'https://openid.net/specs/fapi-message-signing-2_0-final.html',
    section: (number) => (/^[A-Z]/.test(number) ? `appendix-${number}` : `section-${number}`),
  },
  'WAG draft-02': {
    file: 'draft-carleton-workload-authz-grant-02.txt',
    page: 'https://www.ietf.org/archive/id/draft-carleton-workload-authz-grant-02.html',
    section: (number) => (/^[A-Z]/.test(number) ? `appendix-${number}` : `section-${number}`),
  },
};

const RFC = /^RFC (\d+)$/;

/** 引用の出典の書き方。`<仕様の名前> §<節>` で、節は `4.1.2` や付録の `A.1` である。 */
export const SPEC_REFERENCE = /^([^§]+?)(?: §((?:\d+|[A-Z])(?:\.\d+)*))?$/;

/** 出典の名前と節。書き方が違えば undefined。節を書いていなければ section は undefined である。 */
export function parseSpecReference(text) {
  const match = SPEC_REFERENCE.exec(text.trim());
  return match ? { name: match[1].trim(), section: match[2] } : undefined;
}

/** 仕様の写しのファイル名。写しを名指せない仕様なら undefined。 */
export function specFileOf(name) {
  const rfc = RFC.exec(name);
  return rfc ? `rfc${rfc[1]}.txt` : SPECS[name]?.file;
}

/** 出典（`RFC 6749 §4.1.2`）が指す、原文のページの節の URL。知らない仕様なら undefined。 */
export function specUrlOf(reference) {
  const parsed = parseSpecReference(reference);
  if (!parsed) return undefined;
  const { name, section } = parsed;
  const rfc = RFC.exec(name);
  if (rfc) {
    const page = `https://www.rfc-editor.org/rfc/rfc${rfc[1]}.html`;
    if (section === undefined) return page;
    return `${page}#${/^[A-Z]/.test(section) ? 'appendix' : 'section'}-${section}`;
  }
  const spec = SPECS[name];
  if (!spec) return undefined;
  return section === undefined ? spec.page : `${spec.page}#${spec.section(section)}`;
}

/** 記録の文章の中で、仕様の名前が節の番号の前に書かれているときの、その名前。RFC と、SPECS に並べた名前を読む。 */
export function specNameBefore(text) {
  const rfc = /RFC (\d+)\s*$/.exec(text);
  if (rfc) return `RFC ${rfc[1]}`;
  return Object.keys(SPECS).find((name) => new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`).test(text));
}
