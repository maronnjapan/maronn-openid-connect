---
title: "公式スイートから nginx と OP を通して確かめる"
description: 試験用の鍵、ログイン済みの固定ユーザー、証明書の受け渡しとブラウザー操作の範囲を示します。
status: implemented
prs: [314]
focus: [ auth, par, decision, exchange, issuance, verification, revoke ]
---

## このページを読む目的

試験用の鍵、ログイン済みの固定ユーザー、証明書の受け渡しとブラウザー操作の範囲を示します。

## 判断してほしいこと

試験で確認した範囲と、導入する環境で確認する範囲は区別できますか。

## いま見ているところ

[リソースの検証](../resource/) までの各手順を、実際に HTTPS を通して確かめます。

## 実装

### 検証済みの証明書を受け取る

```js title="tests/conformance/fapi2/op.mjs"
  const certificate = headers.get('x-verified-status') === 'SUCCESS'
    ? verifiedCertificateFromPem(decodeURIComponent(headers.get('x-verified-leaf')), headers.get('x-verified-dn'))
    : undefined;
```

nginx で同名ヘッダーを上書きし、OP は nginx だけが接続できるネットワークに置きます。試験用の固定ユーザーを実際のサービスで使わないでください。

### 利用者の操作を分ける

```js title="tests/conformance/fapi2/config.mjs"
const deny = structuredClone(config);
deny.browser[0].tasks[0].commands = [['click', 'css', 'button[value="deny"]']];
writeFileSync('fapi2-deny.json', JSON.stringify(deny));
config.browser.unshift({ match: issuer + '/authorize*', 'match-limit': 1, tasks: [] });
writeFileSync('fapi2-revisit.json', JSON.stringify(config));
```

全試験で承認ボタンを直ちに押すと、拒否や同意前の再訪を試せません。登録と OP のコードを共通にして、公式スイートのブラウザー操作だけを変更します。

## 検討事項

試験環境の設定だけを扱います。OP の判断は各処理のページに記録しました。試験結果はリポジトリの `docs/fapi2-conformance.csv` にあります。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、この処理とテストを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
