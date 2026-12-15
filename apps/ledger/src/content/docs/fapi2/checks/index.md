---
title: "公式スイートから nginx と OP を通して確かめる"
description: 試験用の鍵、テストユーザーのログイン、証明書の受け渡しとブラウザー操作の範囲を示します。
status: implemented
prs: [314]
focus: [ auth, par, decision, exchange, issuance, verification, revoke ]
---

## このページを読む目的

試験用の鍵、テストユーザーのログイン、証明書の受け渡しとブラウザー操作の範囲を示します。

## 判断してほしいこと

試験で確認した範囲と、導入する環境で確認する範囲は区別できますか。

## いま見ているところ

[リソースの検証](../resource/) までの各手順を、実際に HTTPS を通して確かめます。

## 実装

### 前段が検証した証明書を受け取る

```js title="tests/conformance/fapi2/op.mjs"
  headers.delete('client-cert');
  if (headers.get('x-verified-status') === 'SUCCESS') {
    const leaf = new X509Certificate(decodeURIComponent(headers.get('x-verified-leaf')));
    headers.set('client-cert', ':' + leaf.raw.toString('base64') + ':');
  }
  headers.delete('x-verified-status');
  headers.delete('x-verified-leaf');
```

nginx で外部のヘッダーを上書きし、検証が成功したときにだけリーフを RFC 9440 の形式に変換します。OP の待ち受け先には nginx だけが接続できるようにします。

### 拒否と再訪を分ける

```js title="tests/conformance/fapi2/config.mjs"
const deny = structuredClone(config);
deny.browser[0].tasks[0].commands[0][3] = 'otheruser';
deny.browser[0].tasks[1].commands = [['click', 'css', 'button[value="deny"]']];
writeFileSync('fapi2-deny.json', JSON.stringify(deny));
config.browser.unshift({ match: issuer + '/authorize*', 'match-limit': 1, tasks: [] });
writeFileSync('fapi2-revisit.json', JSON.stringify(config));
```

CLI で生成した Hono の OP に、開発用ユーザーと試験用の鍵を設定しました。同意を拒否する場合と、判断する前に再訪する場合でブラウザーの操作を変えています。公式スイートのローカル実行では、本番の鍵管理や外部の API の認可までは確認できません。

## 検討事項

試験環境の設定だけを扱います。OP の判断は各処理のページに記録しました。試験結果はリポジトリの `docs/fapi2-conformance.csv` にあります。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で既存の OP に設定を反映し、生成した OP の処理に沿って実装例と確認方法を更新しました。
