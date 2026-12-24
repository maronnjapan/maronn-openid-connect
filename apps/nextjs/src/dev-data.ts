import { createDatabase, createProviderStores, registerClient } from './app/_oidc-provider/db';
import { registerDevelopmentUsers } from './app/_oidc-provider/development';
import {
  dynamicClientRegistrationConfig,
  extendDynamicClientRegistrationConfig,
} from './app/_oidc-provider/features/dynamic-client-registration/config';
import { idJagConfig } from './app/_oidc-provider/features/id-jag/config';
import {
  readCrossAppAccess,
  readDynamicClientRegistration,
  readRegisteredClients,
  type Environment,
} from './settings';

export async function registerDevelopmentData(env: Environment = process.env): Promise<void> {
  const db = createDatabase();

  for (const client of readRegisteredClients(env['OIDC_CLIENTS_JSON'])) {
    await registerClient(db, client);
  }
  await registerDevelopmentUsers(db);

  applyFeatureSettings(env, db);
}

export function applyFeatureSettings(env: Environment, db: ReturnType<typeof createDatabase>): void {
  Object.assign(
    dynamicClientRegistrationConfig,
    extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, readDynamicClientRegistration(env)),
  );

  const crossAppAccess = readCrossAppAccess(env);
  if (crossAppAccess.allowedAudiences.length > 0) {
    idJagConfig.allowedAudiences = crossAppAccess.allowedAudiences;
  }
  if (crossAppAccess.trustedIdentityProvider) {
    idJagConfig.trustedIdentityProviders = [crossAppAccess.trustedIdentityProvider];
  }
  if (crossAppAccess.allowActorTokens) {
    idJagConfig.allowActorTokens = true;
  }
  if (crossAppAccess.actorTokenResolver === 'access-token') {
    const defaultResolver = idJagConfig.actorTokenResolver;
    const { accessTokenStore } = createProviderStores(db);
    idJagConfig.actorTokenResolver = async (input) => {
      if (input.actorTokenType === 'urn:ietf:params:oauth:token-type:access_token') {
        const info = await accessTokenStore.get(input.actorToken);
        if (info === undefined || info.clientId !== input.clientId) return null;
        if (info.expiresAt <= Math.floor(Date.now() / 1000)) return null;
        return { sub: info.sub };
      }
      return defaultResolver === undefined ? null : defaultResolver(input);
    };
  }
}
