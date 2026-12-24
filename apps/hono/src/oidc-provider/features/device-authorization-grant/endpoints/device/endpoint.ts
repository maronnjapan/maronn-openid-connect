import { defineEndpoint } from '../../../../endpoints/step.js';

/**
 * エンドユーザーがデバイスに表示されたユーザーコードを入力し、そのデバイスのクライアントを承認または拒否する画面を HTML で返して、その決定を記録する。
 * `GET /device` はユーザーコードの入力フォームを返す。
 * `POST /device` はユーザーコードを照合してこのブラウザを結び付け、OP のセッションがあれば承認画面を、なければログインフォームを返す。
 * `POST /device/login` はユーザー名とパスワードを確かめて OP のセッションを作り、承認画面を返す。
 * `POST /device/approve` は承認か拒否をレコードに記録し、完了画面を返す。
 * デバイスは、その結果をトークンエンドポイントへのポーリングで受け取る。
 *
 * 実験的な機能であり、`--enable device-authorization-grant` を付けて生成したときだけ作られる。
 *
 * @spec RFC 8628 §3.3
 */
export const endpoint = defineEndpoint({
  id: 'device',
  order: 140,
  label: 'デバイス認可の確認画面',
  path: '/device',
  methods: ['GET', 'POST'],
  layer: 'browser',
  group: { id: 'device-authorization', label: 'デバイス認可グラント（RFC 8628）' },
  spec: 'RFC 8628 §3.3',
  feature: 'device-authorization-grant',
  rearrangeable: false,
  // Defined before the first step: the values the page took out of the request (request.ts of the feature).
  initial: ['input'],
  steps: [
    'prepare-user-code-form',
    'submit-user-code',
    'submit-login',
    'submit-decision',
  ],
  edges: {
    chain: false,
    extra: [
      { from: 'prepare-user-code-form', to: 'submit-user-code', kind: 'flow' },
      { from: 'submit-user-code', to: 'submit-login', label: 'OP のセッションなし', kind: 'branch' },
      { from: 'submit-user-code', to: 'submit-decision', label: 'OP のセッションあり', kind: 'branch' },
      { from: 'submit-login', to: 'submit-decision', kind: 'flow' },
    ],
  },
});
