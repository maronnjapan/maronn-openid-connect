# 仕様の写し

対応の台帳（`apps/ledger/src/content/docs/`）のケースの記録が「根拠」に引く条文を、原文と照らし合わせるための写しです。
台帳の検査（`apps/ledger/scripts/lint-ledger.mjs`）は、引用が、名指しした節（`— RFC 6749 §4.1.2` なら §4.1.2 とその下の節）の本文に一字一句あるかを確かめます。
比べる前に、ページの見出しと脚注、改ページを除き、空白をまとめます。

| ファイル | 仕様 | 取り出し元 |
| --- | --- | --- |
| `rfc6749.txt` | RFC 6749 The OAuth 2.0 Authorization Framework | https://datatracker.ietf.org/doc/html/rfc6749 の本文（改ページは改ページ文字にした） |
| `rfc7523.txt` | RFC 7523 JSON Web Token (JWT) Profile for OAuth 2.0 Client Authentication and Authorization Grants | https://www.rfc-editor.org/rfc/rfc7523.txt |
| `draft-carleton-workload-authz-grant-02.txt` | Workload Authorization Grant（Internet-Draft の第 2 版、2026-11-02）。台帳では `WAG draft-02` と書く | https://www.ietf.org/archive/id/draft-carleton-workload-authz-grant-02.txt |
| `openid-connect-core-1_0.txt` | OpenID Connect Core 1.0 incorporating errata set 2（2023-12-15）。台帳では `OIDC Core 1.0` と書く | https://openid.net/specs/openid-connect-core-1_0.txt |

- RFC のファイル名は `rfc<番号>.txt` にする。台帳の記録が新しい仕様を引くときに、その仕様の写しをここに足す。
- RFC 以外の仕様は、OpenID Foundation が公開するテキスト版のファイル名で置き、台帳で書く名前とファイル名の対応を `apps/ledger/scripts/lint-ledger.mjs` の `SPEC_FILES` に足す。
- Internet-Draft は、IETF が公開するテキスト版を `draft-<名前>-<版>.txt` のファイル名で置き、台帳で書く名前（版を含める）とファイル名の対応を `SPEC_FILES` に足す。ドラフトは版ごとに別の仕様として扱い、新しい版が出ても古い版の写しを書き換えない。
- RFC と Internet-Draft の本文は BCP 78 と IETF Trust の Legal Provisions に従い、改変せずに置く。
- OpenID Foundation の仕様は、その仕様の Notices にある OpenID Foundation の許諾（仕様の開発と実装のための複製・配布を、OpenID Foundation を出典として示すことを条件に認める）に従い、改変せずに置く。出典は OpenID Foundation である。
