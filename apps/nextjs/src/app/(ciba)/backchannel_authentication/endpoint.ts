import { defineEndpoint } from '../../_oidc-provider/endpoints/step';

/**
 * クライアントから CIBA の認証リクエスト（ポーリングモード）を受け付け、`auth_req_id` を JSON で返す。
 * クライアントを認証し、要求されたスコープとパラメータを検証してから、`login_hint` で示されたユーザー宛ての保留中のリクエストを保存する。
 * クライアントは `auth_req_id` でトークンエンドポイントをポーリングし、エンドユーザーが `/ciba` の画面で承認するとトークンを受け取る。
 * mTLS の機能があれば、`self_signed_tls_client_auth` か `tls_client_auth` を登録したクライアントを、リクエストのクライアント証明書で認証する（証明書が登録と合わなければ 401 の `invalid_client`）。
 * 検証に失敗すると、OAuth のエラーレスポンスを返す。
 *
 * 実験的な機能であり、`--enable ciba` を付けて生成したときだけ作られる。
 *
 * @spec CIBA Core 1.0 §7
 */
export const endpoint = defineEndpoint({
  id: 'backchannel-authentication',
  order: 150,
  label: 'バックチャネル認証エンドポイント',
  path: '/backchannel_authentication',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'backchannel-authentication', label: 'CIBA（ポーリングモード）' },
  spec: 'CIBA Core 1.0 §7',
  feature: 'ciba',
  rearrangeable: true,
  // Defined before the first step: the request the block function takes (the mappers of request.ts read it).
  initial: ['request'],
  steps: [
    'parse-request',
    'authenticate-mtls-ciba-client',
    'authenticate-client',
    'validate-client-scope',
    'create-request',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'backchannel-authentication', to: 'ciba', label: 'エンドユーザーが承認', kind: 'flow', order: 150 },
    { from: 'backchannel-authentication', to: 'token', label: 'auth_req_id（ポーリング）', kind: 'flow', order: 160 },
  ],
});
