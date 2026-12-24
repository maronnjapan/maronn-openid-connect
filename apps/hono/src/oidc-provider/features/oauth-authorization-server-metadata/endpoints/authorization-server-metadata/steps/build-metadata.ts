import { step } from '../../../../../endpoints/step.js';

export { buildDiscoveryMetadata } from '../../../../../endpoints/discovery/steps/build-metadata.js';

export const meta = step({
  id: 'build-metadata',
  endpoint: 'authorization-server-metadata',
  feature: 'oauth-authorization-server-metadata',
  kind: 'transform',
  label: 'OP のメタデータを組み立てる',
  spec: 'OIDC Discovery 1.0 §3 / RFC 8414',
  function: 'buildDiscoveryMetadata',
  consumes: ['idTokenSigningKeys', 'userinfoSigningAlgValues'],
  produces: ['metadata'],
  removable: false,
});
