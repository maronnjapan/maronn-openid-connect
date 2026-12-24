import type { DeviceOutcome } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'prepare-user-code-form',
  endpoint: 'device',
  feature: 'device-authorization-grant',
  kind: 'resolve',
  label: 'ユーザーコードの入力フォームを用意する',
  spec: 'RFC 8628 §3.3.1',
  function: 'prepareDeviceUserCodeForm',
  consumes: ['input'],
  produces: [],
  removable: false,
});

/**
 * ユーザーコードの入力フォームを出す結果を返す。
 *
 * `GET /device` の処理である。
 * `userCode` はクエリの `user_code`（request.ts の `deviceUserCodeQueryOf()`）で、入力欄にあらかじめ入れるために、そのまま結果に入れる。
 * フォームが送られるまで何も調べず、何も書き換えないので、`verification_uri_complete` を開くだけでは、コードは使われず、有効かどうかも分からない。
 *
 * @spec RFC 8628 §3.3.1
 */
export function prepareDeviceUserCodeForm(userCode: string): DeviceOutcome {
  return { kind: 'code_entry', userCode };
}
