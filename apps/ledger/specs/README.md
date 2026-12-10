# 仕様の写し

対応の台帳（`apps/ledger/src/content/docs/`）のケースの記録が「根拠」に引く条文を、原文と照らし合わせるための写しです。
台帳の検査（`apps/ledger/scripts/lint-ledger.mjs`）は、引用が、名指しした節（`— RFC 6749 §4.1.2` なら §4.1.2 とその下の節）の本文に一字一句あるかを確かめます。
比べる前に、ページの見出しと脚注、改ページを除き、空白をまとめます。
Markdown 版の写し（`.md`）は見出しに節の番号を持たないので、公開されている版と同じように、`{mainmatter}` から後の見出しを深さの順に数えて番号を求めます（`{backmatter}` から後の最上位の見出しは付録 A、B…）。

| ファイル | 仕様 | 取り出し元 |
| --- | --- | --- |
| `rfc6749.txt` | RFC 6749 The OAuth 2.0 Authorization Framework | https://datatracker.ietf.org/doc/html/rfc6749 の本文（改ページは改ページ文字にした） |
| `rfc7517.txt` | RFC 7517 JSON Web Key (JWK) | https://www.rfc-editor.org/rfc/rfc7517.txt |
| `rfc8705.txt` | RFC 8705 OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens | https://www.rfc-editor.org/rfc/rfc8705.txt |
| `rfc9440.txt` | RFC 9440 Client-Cert HTTP Header Field | https://www.rfc-editor.org/rfc/rfc9440.txt |
| `rfc9449.txt` | RFC 9449 OAuth 2.0 Demonstrating Proof of Possession (DPoP) | https://www.rfc-editor.org/rfc/rfc9449.txt |
| `openid-connect-core-1_0.txt` | OpenID Connect Core 1.0 incorporating errata set 2（2023-12-15）。台帳では `OIDC Core 1.0` と書く | https://openid.net/specs/openid-connect-core-1_0.txt |
| `fapi-security-profile-2_0-final.md` | FAPI 2.0 Security Profile（Final）。台帳では `FAPI 2.0 Security Profile` と書く | https://openid.net/specs/fapi-security-profile-2_0-final.md |

- RFC のファイル名は `rfc<番号>.txt` にする。台帳の記録が新しい仕様を引くときに、その仕様の写しをここに足す。
- RFC 以外の仕様は、OpenID Foundation が公開するテキスト版のファイル名で置き、台帳で書く名前とファイル名の対応を `apps/ledger/scripts/lint-ledger.mjs` の `SPEC_FILES` に足す。テキスト版が公開されていない仕様（FAPI 2.0 Security Profile）は、公開されている Markdown 版を置く。引用は Markdown の記法（`[@!RFC6749]` やバッククォート）も含めて一字一句そのまま引く。
- RFC の本文は BCP 78 と IETF Trust の Legal Provisions に従い、改変せずに置く。
- OpenID Foundation の仕様は、その仕様の Notices にある OpenID Foundation の許諾（仕様の開発と実装のための複製・配布を、OpenID Foundation を出典として示すことを条件に認める）に従い、改変せずに置く。出典は OpenID Foundation である。
