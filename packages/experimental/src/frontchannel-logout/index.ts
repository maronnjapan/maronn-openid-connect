/**
 * OpenID Connect Front-Channel Logout 1.0 — Final (2022-09-12)
 *
 * **Experimental**: この機能の API は安定していない。マイナーリリースでも
 * 破壊的に変更されることがある。本番運用の前に
 * `docs/library-document` の Experimental セクションを確認すること。
 *
 * `@maronn-openid-connect/core` とは別 package であり、CLI で
 * `--enable frontchannel-logout` を明示したときのみ生成コードから利用される。
 *
 * このモジュールは、iframe に描くログアウトの URI の組み立てと、登録できる URI の判定だけを持つ純関数群で、
 * 画面とログインしたクライアントの記録は生成コード側の責務である。
 */
export { buildFrontChannelLogoutUri, isRegistrableFrontChannelLogoutUri } from './logout-uri.js';
