# 仕様の写し

対応の台帳（`src/content/docs/ledger/`）の記録が「根拠」に引く条文を、原文と照らし合わせるための写しです。
`.github/scripts/lint-ledger.mjs` は、引用が、名指しした節（`— RFC 6749 §4.1.2` なら §4.1.2 とその下の節）の本文に一字一句あるかを確かめます。
比べる前に、ページの見出しと脚注、改ページを除き、空白をまとめます。

| ファイル | 仕様 | 取り出し元 |
| --- | --- | --- |
| `rfc6749.txt` | RFC 6749 The OAuth 2.0 Authorization Framework | https://datatracker.ietf.org/doc/html/rfc6749 の本文（改ページは改ページ文字にした） |

- ファイル名は `rfc<番号>.txt` にする。台帳の記録が新しい仕様を引くときに、その仕様の写しをここに足す。
- RFC の本文は BCP 78 と IETF Trust の Legal Provisions に従い、改変せずに置く。
