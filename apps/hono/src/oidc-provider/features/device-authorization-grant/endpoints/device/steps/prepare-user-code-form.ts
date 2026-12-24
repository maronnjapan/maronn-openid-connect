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

export function prepareDeviceUserCodeForm(userCode: string): DeviceOutcome {
  return { kind: 'code_entry', userCode };
}
