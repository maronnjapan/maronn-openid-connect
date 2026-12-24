# 仕様の写し

対応の台帳（`apps/ledger/src/content/docs/`）の記録が引く条文を、原文と照らし合わせるための写しです。
記録は、仕様の定めを書くときに、言い換えだけで済ませず原文を引用し、引用の最後の行を `— RFC 6749 §4.1.2` で閉じます。
台帳の検査（`apps/ledger/scripts/lint-ledger.mjs`）は、どのページの引用も、名指しした節の本文（その下の節を除く）に一字一句あるかを確かめます。
比べる前に、ページの見出しと脚注、改ページを除き、空白をまとめます。
Markdown 版の写し（`.md`）は見出しに節の番号を持たないので、公開されている版と同じように、`{mainmatter}` から後の見出しを深さの順に数えて番号を求めます（`{backmatter}` から後の最上位の見出しは付録 A、B…）。
台帳のサイトは、引用の最後の行を、原文のページの同じ節へのリンクにします。

| ファイル | 仕様 | 取り出し元 |
| --- | --- | --- |
| `rfc5280.txt` | RFC 5280 Internet X.509 Public Key Infrastructure Certificate and Certificate Revocation List (CRL) Profile | https://www.rfc-editor.org/rfc/rfc5280.txt |
| `rfc6749.txt` | RFC 6749 The OAuth 2.0 Authorization Framework | https://datatracker.ietf.org/doc/html/rfc6749 の本文（改ページは改ページ文字にした） |
| `rfc7009.txt` | RFC 7009 OAuth 2.0 Token Revocation | https://www.rfc-editor.org/rfc/rfc7009.txt |
| `rfc7515.txt` | RFC 7515 JSON Web Signature (JWS) | https://www.rfc-editor.org/rfc/rfc7515.txt |
| `rfc7517.txt` | RFC 7517 JSON Web Key (JWK) | https://www.rfc-editor.org/rfc/rfc7517.txt |
| `rfc7523.txt` | RFC 7523 JSON Web Token (JWT) Profile for OAuth 2.0 Client Authentication and Authorization Grants | https://www.rfc-editor.org/rfc/rfc7523.txt |
| `rfc7591.txt` | RFC 7591 OAuth 2.0 Dynamic Client Registration Protocol | https://www.rfc-editor.org/rfc/rfc7591.txt |
| `rfc7662.txt` | RFC 7662 OAuth 2.0 Token Introspection | https://www.rfc-editor.org/rfc/rfc7662.txt |
| `rfc8414.txt` | RFC 8414 OAuth 2.0 Authorization Server Metadata | https://www.rfc-editor.org/rfc/rfc8414.txt |
| `rfc8693.txt` | RFC 8693 OAuth 2.0 Token Exchange | https://www.rfc-editor.org/rfc/rfc8693.txt |
| `rfc8705.txt` | RFC 8705 OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens | https://www.rfc-editor.org/rfc/rfc8705.txt |
| `rfc9440.txt` | RFC 9440 Client-Cert HTTP Header Field | https://www.rfc-editor.org/rfc/rfc9440.txt |
| `rfc9449.txt` | RFC 9449 OAuth 2.0 Demonstrating Proof of Possession (DPoP) | https://www.rfc-editor.org/rfc/rfc9449.txt |
| `draft-carleton-workload-authz-grant-02.txt` | Workload Authorization Grant（Internet-Draft の第 2 版、2026-11-02）。台帳では `WAG draft-02` と書く | https://www.ietf.org/archive/id/draft-carleton-workload-authz-grant-02.txt |
| `openid-connect-core-1_0.txt` | OpenID Connect Core 1.0 incorporating errata set 2（2023-12-15）。台帳では `OIDC Core 1.0` と書く | https://openid.net/specs/openid-connect-core-1_0.txt |
| `openid-connect-discovery-1_0.txt` | OpenID Connect Discovery 1.0 incorporating errata set 2（2023-12-15）。台帳では `OIDC Discovery 1.0` と書く | https://openid.net/specs/openid-connect-discovery-1_0.txt |
| `openid-connect-rpinitiated-1_0.txt` | OpenID Connect RP-Initiated Logout 1.0（2022-09-12）。台帳では `OIDC RP-Initiated Logout 1.0` と書く | https://openid.net/specs/openid-connect-rpinitiated-1_0.txt |
| `openid-connect-session-1_0.txt` | OpenID Connect Session Management 1.0（2022-09-12）。台帳では `OIDC Session Management 1.0` と書く | https://openid.net/specs/openid-connect-session-1_0.txt |
| `openid-connect-frontchannel-1_0.txt` | OpenID Connect Front-Channel Logout 1.0（2022-09-12）。台帳では `OIDC Front-Channel Logout 1.0` と書く | https://openid.net/specs/openid-connect-frontchannel-1_0.txt |
| `openid-connect-backchannel-1_0.txt` | OpenID Connect Back-Channel Logout 1.0 incorporating errata set 1（2023-12-15）。台帳では `OIDC Back-Channel Logout 1.0` と書く | https://openid.net/specs/openid-connect-backchannel-1_0.txt |
| `oauth-v2-jarm.txt` | JWT Secured Authorization Response Mode for OAuth 2.0 (JARM) incorporating errata set 1（2025-08-17）。台帳では `JARM` と書く | https://openid.net/specs/oauth-v2-jarm.html の本文をテキストにした |
| `openid-financial-api-part-2-1_0.txt` | Financial-grade API Security Profile 1.0 - Part 2: Advanced（2021-03-12）。台帳では `FAPI 1.0 Advanced` と書く | https://openid.net/specs/openid-financial-api-part-2-1_0.html の本文をテキストにした |
| `fapi-message-signing-2_0-final.md` | FAPI 2.0 Message Signing Final | https://openid.net/specs/fapi-message-signing-2_0-final.md |
| `fapi-security-profile-2_0-final.md` | FAPI 2.0 Security Profile（Final）。台帳では `FAPI 2.0 Security Profile` と書く | https://openid.net/specs/fapi-security-profile-2_0-final.md |

- RFC のファイル名は `rfc<番号>.txt` にする。台帳では `RFC <番号>` と書き、写しと原文のページは番号から引く。
- RFC 以外の仕様は、台帳で書く名前、写しのファイル名、原文のページを `apps/ledger/specs.mjs` の `SPECS` に足す。検査とサイトは、どちらもそこから引く。
- 発行元がテキスト版を出している仕様は、そのテキスト版を置く。テキスト版が無く、発行元が Markdown 版を出している仕様（FAPI 2.0 Security Profile）は、その Markdown 版を変えずに置く。引用は Markdown の記法（`[@!RFC6749]` やバッククォート）も含めて一字一句そのまま引く。
- テキスト版も Markdown 版も無い仕様は、HTML 版の本文をテキストにして置く。節の見出しは行の先頭に節の番号から書き（付録は `Appendix A.` か `A.1.`）、本文は字下げする。目次、段落の印、ページ内を移るためのリンクは除き、文言は変えない。
- Internet-Draft は、IETF が公開するテキスト版を `draft-<名前>-<版>.txt` のファイル名で置き、台帳で書く名前には版を含める。ドラフトは版ごとに別の仕様として扱い、新しい版が出ても古い版の写しを書き換えない。
- RFC と Internet-Draft の本文は BCP 78 と IETF Trust の Legal Provisions に従い、改変せずに置く。
- OpenID Foundation の仕様は、その仕様の Notices にある OpenID Foundation の許諾（仕様の開発と実装のための複製・配布を、OpenID Foundation を出典として示すことを条件に認める）に従い、文言を変えずに置く。出典は OpenID Foundation である。
