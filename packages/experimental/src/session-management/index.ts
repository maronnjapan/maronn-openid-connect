/**
 * OpenID Connect Session Management 1.0 — Final (2022-09-12)
 *
 * **Experimental**: この機能の API は安定していない。マイナーリリースでも
 * 破壊的に変更されることがある。本番運用の前に
 * `docs/library-document` の Experimental セクションを確認すること。
 *
 * `@maronn-openid-connect/core` とは別 package であり、CLI で
 * `--enable session-management` を明示したときのみ生成コードから利用される。
 *
 * このモジュールは、`session_state` の計算とオリジンの決定だけを持つ純関数群で、
 * OP のブラウザ状態の Cookie と check_session_iframe の画面は生成コード側の責務である。
 */
export { computeSessionState, originOf } from './session-state.js';
