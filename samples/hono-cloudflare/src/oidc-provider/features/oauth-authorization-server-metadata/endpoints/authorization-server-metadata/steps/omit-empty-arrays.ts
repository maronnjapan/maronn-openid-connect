import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'omit-empty-arrays',
  endpoint: 'authorization-server-metadata',
  feature: 'oauth-authorization-server-metadata',
  kind: 'transform',
  label: '要素が 0 の配列の項目を除く',
  spec: 'RFC 8414 §3.2',
  function: 'omitEmptyArrays',
  consumes: ['metadata'],
  produces: ['serverMetadata'],
  removable: false,
});

/**
 * メタデータから、値が要素 0 の配列である項目を除いた新しいオブジェクトを返す。
 *
 * RFC 8414 の応答では、複数の値を持つ項目を JSON の配列で表し、要素が 0 の項目は応答から除く（RFC 8414 §3.2 の MUST）。
 * 機能が設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported` など）は、設定によって要素が 0 になる。
 * 配列でない項目と、要素が 1 つ以上の配列の項目は、そのまま残す。
 * 渡したメタデータは変えない。
 *
 * @spec RFC 8414 §3.2
 */
export function omitEmptyArrays(metadata: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => !(Array.isArray(value) && value.length === 0)),
  );
}
