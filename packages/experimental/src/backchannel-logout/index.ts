/**
 * OpenID Connect Back-Channel Logout 1.0 incorporating errata set 1 (2023-12-15)
 *
 * **Experimental**: この機能の API は安定していない。マイナーリリースでも
 * 破壊的に変更されることがある。本番運用の前に
 * `docs/library-document` の Experimental セクションを確認すること。
 *
 * `@maronn-openid-connect/core` とは別 package であり、CLI で
 * `--enable backchannel-logout` を明示したときのみ生成コードから利用される。
 *
 * このモジュールは、ログアウトトークンの claim、ログアウトリクエストの本文、RP の応答の判定だけを持つ純関数群で、
 * 署名、送信、ログインしたクライアントの記録は生成コード側の責務である。
 */
export {
  BACKCHANNEL_LOGOUT_EVENT,
  LOGOUT_TOKEN_TYPE,
  buildLogoutRequestBody,
  buildLogoutTokenClaims,
  isSuccessfulLogoutResponse,
  type LogoutTokenClaims,
} from './logout-token.js';
