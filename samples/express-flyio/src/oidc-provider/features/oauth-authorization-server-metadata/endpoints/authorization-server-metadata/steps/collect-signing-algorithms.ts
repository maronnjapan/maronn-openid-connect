import { step } from '../../../../../endpoints/step.js';

export { collectAdvertisedSigningKeys } from '../../../../../endpoints/discovery/steps/collect-signing-algorithms.js';

export const meta = step({
  id: 'collect-signing-algorithms',
  endpoint: 'authorization-server-metadata',
  feature: 'oauth-authorization-server-metadata',
  kind: 'resolve',
  label: '公開する署名アルゴリズムを集める',
  spec: 'OIDC Core 1.0 §15.1 / §5.3.2',
  function: 'collectAdvertisedSigningKeys',
  consumes: [],
  produces: ['idTokenSigningKeys', 'userinfoSigningAlgValues'],
  removable: false,
});
