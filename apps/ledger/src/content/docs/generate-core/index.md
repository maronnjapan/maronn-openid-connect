---
title: "core を npm で配るのをやめ、生成するコードに含める"
description: "@maronn-openid-connect/core を npm で公開するのをやめ、maronn-oidc generate が core のソースを生成するコードに写す。experimental と google-login は npm に残し、core を使わない形にする。"
status: implemented
started: 2026-12-19
agreed: { on: 2026-12-19, how: individual, where: chat, timing: before }
prs: [ 327, 328, 329 ]
---

## このページを読む目的

core の配り方を、npm のパッケージから、CLI が生成するコードの一部に変える対応の全体を読むページです。
何を、なぜ変えるかと、4 つの段がそれぞれ図のどこを変えるかが分かります。
読んだ後は、[core のソースを、写しても型検査が通る形にする](./core-source-types/) から順に、PR ごとの実装方針を読んでください。

## 判断してほしいこと

- 対応の範囲と、しないと決めたことは、2026-12-19 の会話で人が決めました（「合意」の節）。この範囲について、残っている判断はありません。
- 実装方針を、段ごとに 4 つのページに分けた形でよいか。

## 全体像

```mermaid
flowchart TD
  source["apps/hono/src/oidc-provider/core：core のソース（packages/core/src から移す）"]:::changed
  workspace["apps/hono と packages/live-op は相対パスで、apps/nextjs は re-export を通して core を読む"]:::changed
  npmCore["npm の @maronn-openid-connect/core"]:::changed
  templates["CLI のビルド：Hono のソースと一緒に core を templates/ に写す"]:::changed
  generate["maronn-oidc generate：core を core/ に置く。Next.js では re-export の代わりに core のファイルを置く"]:::changed
  output["生成したコード：エンドポイントと機能が core/ を import する"]:::changed
  manifest[".maronn-openid-connect.json：生成したファイルのハッシュ"]:::changed
  update["生成し直す：利用者が変えていないファイルだけを上書きする"]:::changed
  experimental["npm の experimental：core の関数の写しを internal/ に持つ"]:::changed
  googleLogin["npm の google-login：core を使わない"]:::changed
  source --> workspace
  source -.->|公開をやめる| npmCore
  source --> templates
  templates --> generate
  generate --> output
  generate --> manifest
  manifest --> update
  update --> output
  experimental -->|npm から入れる| output
  googleLogin -->|npm から入れる| output
```

今は、core のソース（`packages/core/src`）が npm のパッケージとして公開され、生成したコードと、experimental、google-login が、npm の core を import しています。
この対応の後は、図のように流れます。

- core のソースは、パッケージにせず `apps/hono/src/oidc-provider/core/` に置きます。apps/hono と packages/live-op は相対パスで import し、apps/nextjs は `src/app/_oidc-provider/core/index.ts` の re-export を通して読みます。
- CLI のビルドが、core を Hono のソースと一緒に、テストを除いて `templates/` に写します。公開する CLI には `apps/` が無いためです。
- `maronn-oidc generate` が、core を生成物の `core/` に置きます。Next.js の生成物では、re-export のファイルの代わりに core のファイルを `_oidc-provider/core/` に置きます。エンドポイントと機能のファイルは、apps と同じく相対パスで core を import します。
- `generate` は、生成したファイルごとのハッシュを `.maronn-openid-connect.json` に記録します。生成し直すときは、ハッシュと同じ内容のまま、つまり利用者が変えていないファイルだけを上書きします。
- experimental と google-login は npm で公開し続けますが、core を import しません。experimental は、core から使っていた関数を `internal/` に写して持ちます。
- core は npm への公開をやめ、`packages/core` は消します。

apps/hono、apps/nextjs、packages/live-op の箱も変えます。
どれも、ワークスペースのパッケージ名で `packages/core` を読んでいたためです。
OP の振る舞いは変えません。

## したこと

4 つの段に分けて、次のことをしました。

1. core のソースが、Node の型を入れていない tsconfig でも型検査を通るように、型の取り方を直しました。
2. experimental と google-login が core を import しない形にしました。
3. core を apps/hono に移して `packages/core` を消し、CLI が core のソースを生成物に写すようにしました。
4. 生成し直すときに、利用者が変えていないファイルだけを上書きする `generate --update` を足しました。

OP の振る舞いは変えていません。

## 背景

このリポジトリは、仕様を検証するために使うものです。
CLI で生成した OP のコードのうち、エンドポイントと機能の部分は、利用者が読んで変えられます。
一方、仕様に従う処理の多くは npm の core にあり、利用者は手元のコードとして読むことも、変えて試すこともできません。
core の部分も含めて利用者が読んで変えられるように、core を npm で配るのをやめ、生成するコードに含めます。

experimental は npm で公開し続けます。
今の experimental は core を peerDependency にしているので、core を npm から外すと、experimental を入れた利用者のアプリで core が解決できなくなります。
そのため、CLI を変える前に、experimental と google-login が core を使わない形に変えます。

調べた結果と手順の詳細は、リポジトリの `docs/plan-generate-core.md` にあります。

## 実装方針

実装は、4 つの段に分けました。
PR 1 と PR 2 の段は、それぞれ PR にしました。
PR 3 と PR 4 の段は、1 つの PR にまとめ、同じ Version Packages PR でリリースします。
2026-12-19 の会話で、人が、PR を細かく分けるとトークンを多く使うので避けたいと言ったためです。
どの PR の後も、main がビルドとテストを通る順にしています。

- [core のソースを、写しても型検査が通る形にする](./core-source-types/) — PR 1 です。core の 2 つのファイルが `node:crypto` から取っていた型をグローバルの型に替え、core が自分のファイルだけを相対パスで import することを lint で検査します。利用者に見える変更はありません。
- [experimental と google-login が core を使わないようにする](./experimental-without-core/) — PR 2 です。PR 1 で整えた core のうち、experimental が使う関数とクラス 13 個と型 10 個を、JSDoc とテストごと experimental の `internal/` に写します。google-login は nonce の乱数を、Web Crypto の `crypto.getRandomValues()` で作ります。core は、この PR の後も npm に残ります。
- [CLI が core を生成し、core のパッケージを消す](./cli-generates-core/) — PR 3 です。PR 2 で core を使う公開パッケージが無くなったので、core のソースを apps/hono に移して `packages/core` を消し、CLI が core を生成物に写すようにします。samples を生成し直します。
- [生成コードを更新する手段を足す](./update-generated-code/) — PR 4 です。PR 3 で core が生成物に入ると、core の修正は生成し直すことでしか取り込めません。利用者が変えていないファイルだけを上書きする手段を足します。

この対応では、次のことはしません。

- experimental の機能やファイルを、apps や `features/` へ移しません。experimental は npm で公開し続けるためです。
- ビルドのときに core を experimental へ写す、同梱する、といった仕組みを入れません。仕組みを増やさず、experimental が使う関数だけを自分で持ちます。
- experimental の関数の名前、引数、export を変えません。生成し直していない利用者のコードが、新しい experimental でも動くようにするためです。
- OP の振る舞いを変えません。
- npm での操作（`npm deprecate`、Trusted Publisher の設定）はしません。リリースの後に人がします。

## 合意

- 2026-12-19：会話で個別に合意した。依頼の中で、次のことを決めたと言った。core は npm で配るのをやめ、packages/core は private な生成元としてリポジトリに残し、CLI がそこから生成物の core/ へ写す。experimental は npm で公開し続け、機能は experimental に置いたまま features/ へ移さない。experimental は core を使わず、core から使っていた関数と型を自分の中に持つ（core と重複してよい）。google-login も experimental と同じ扱いにする。生成コードを更新する手段（利用者が変えていないファイルだけを上書きする）を同じリリースに入れる。しないこととして、experimental の機能やファイルを移さない、ビルドのときに core を experimental へ写す・同梱する仕組みを入れない、experimental の関数の名前・引数・export を変えない、OP の振る舞いを変えない、npm での操作はしない、を挙げた。PR を 4 つに分けて順に出す。この依頼を会話での合意として台帳に記録してよいと言った。

## 経緯

- PR #327 で、この対応の記録を足し、core の型の取り方を直して、core の import を検査する lint を足しました。
- PR #328 で、experimental と google-login が core を使わない形にしました。関数ごとの意図は `apps/map/changes/experimental-without-core.md` にあります。
- PR #329 で、core を `apps/hono/src/oidc-provider/core` へ移して `packages/core` を消し、CLI が core を生成物に写すようにしました。`generate --update` で、利用者が変えていないファイルだけを上書きできるようにしました。
- PR #329 は、最初は `packages/core` を private な生成元として残す形で作りました。2026-12-19 の会話で、人がその形は見て分かりにくいと返したので、core をパッケージとして残さない形に作り直しました（[PR 3 の実装方針](./cli-generates-core/)の「合意」）。
