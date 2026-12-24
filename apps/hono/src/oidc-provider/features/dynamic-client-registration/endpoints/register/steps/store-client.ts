import { hashClientSecret } from '../../../../../core/index.js';
import type { DynamicallyRegisteredClient } from '../../../registered-client.js';
import { RegistrationEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import { toClientRegistration } from '../../../store.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'store-client',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'persist',
  label: '登録数の上限を確かめてクライアントを保存する',
  spec: 'RFC 7591 §5',
  function: 'storeRegisteredClient',
  consumes: ['client', 'dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
  produces: [],
  removable: false,
});

export async function storeRegisteredClient(deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig' | 'dynamicClientStore'>, client: DynamicallyRegisteredClient): Promise<void> {
  const config = deps.dynamicClientRegistrationConfig;
  const store = deps.dynamicClientStore;
  if ((await store.count()) >= config.maxRegisteredClients) {
    throw inventoryCapError();
  }
  const clientSecretHash = client.clientSecret === undefined ? undefined : await hashClientSecret(client.clientSecret);
  await store.save(toClientRegistration(client, { clientSecretHash, jwksPurposes: config.jwksPurposes }));
  // [^dynamic-client-registration.register.store-client.1]
  if ((await store.count()) > config.maxRegisteredClients) {
    await store.delete(client.clientId);
    throw inventoryCapError();
  }
}

function inventoryCapError(): RegistrationEndpointError {
  return new RegistrationEndpointError({
    status: 429,
    body: { error: 'too_many_registrations', error_description: 'registration limit reached' },
  });
}
