import type { EndpointResponse } from '../../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'discovery',
  kind: 'respond',
  label: 'キャッシュ可能な JSON で応答する',
  spec: 'RFC 8414 §3.2',
  function: 'respondDiscovery',
  consumes: ['metadata'],
  produces: [],
  removable: false,
});

export function respondDiscovery(metadata: Record<string, unknown>): EndpointResponse {
  return { status: 200, body: metadata, headers: { 'Cache-Control': 'public, max-age=3600' } };
}
