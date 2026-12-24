import { step } from '../../../../../endpoints/step.js';

export { respondDiscovery } from '../../../../../endpoints/discovery/steps/respond.js';

export const meta = step({
  id: 'respond',
  endpoint: 'authorization-server-metadata',
  feature: 'oauth-authorization-server-metadata',
  kind: 'respond',
  label: 'キャッシュ可能な JSON で応答する',
  spec: 'RFC 8414 §3.2',
  function: 'respondDiscovery',
  consumes: ['metadata'],
  produces: [],
  removable: false,
});
