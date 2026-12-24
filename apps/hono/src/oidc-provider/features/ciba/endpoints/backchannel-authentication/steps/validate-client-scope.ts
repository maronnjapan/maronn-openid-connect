import { type TokenClientInfo, findUnregisteredClientScopes } from '../../../../../core/index.js';
import { BackchannelAuthenticationError } from '../../../errors.js';
import { findUnsupportedScopes } from '../../../../../scopes.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'validate-client-scope',
  endpoint: 'backchannel-authentication',
  feature: 'ciba',
  kind: 'validate',
  label: '要求されたスコープを登録内容と照合する',
  spec: 'RFC 7591 §2 / RFC 6749 §3.3',
  function: 'validateCibaClientScope',
  consumes: ['params', 'client'],
  produces: [],
  removable: false,
});

export function validateCibaClientScope(params: Record<string, string>, client: TokenClientInfo): void {
  // [^ciba.backchannel-authentication.validate-client-scope.1]
  const unsupportedScopes = findUnsupportedScopes(
    (params['scope'] ?? '')
      .split(' ')
      .filter((scope) => scope.length > 0 && scope !== 'offline_access'),
  );
  if (unsupportedScopes.length > 0) {
    throw new BackchannelAuthenticationError(
      'invalid_scope',
      'Unsupported scope: ' + unsupportedScopes.join(' '),
    );
  }

  const unregisteredScopes = findUnregisteredClientScopes(
    (params['scope'] ?? '').split(' ').filter((scope) => scope.length > 0),
    client.scope,
  );
  if (unregisteredScopes.length > 0) {
    throw new BackchannelAuthenticationError(
      'invalid_scope',
      'Client is not registered for scope: ' + unregisteredScopes.join(' '),
    );
  }
}
