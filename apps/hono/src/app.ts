import { Hono } from 'hono';
import { applyOidc } from './oidc-provider/hono.js';
import { createDatabase, createProviderStores, registerClient } from './oidc-provider/db/index.js';
import { registerDevelopmentUsers } from './oidc-provider/development.js';
import { idJagConfig } from './oidc-provider/features/id-jag/config.js';
import { wagDraft02Config } from './oidc-provider/features/wag-draft-02/config.js';
import { createOperatorApp } from './operator.js';
import {
  createRotatingSigningKeyProvider,
  echoRequestedAcr,
  readClientJwksUri,
  readCrossAppAccess,
  readDynamicClientRegistration,
  readOAuthProfile,
  readRequestUri,
  readRegisteredClients,
  readServerAddress,
  readSigningKey,
  readWagDraft02Registrations,
  type Environment,
} from './settings.js';

export async function createServerApp(env: Environment): Promise<Hono> {
  const { issuer } = readServerAddress(env);
  const db = createDatabase();

  for (const client of readRegisteredClients(env['OIDC_CLIENTS_JSON'])) {
    await registerClient(db, client);
  }
  await registerDevelopmentUsers(db);

  applyCrossAppAccess(env, db);
  applyWagDraft02(env);

  const app = new Hono();
  app.get('/', (c) => c.text('maronn-openid-connect Hono app'));
  app.get('/health', (c) => c.json({ status: 'ok' }));
  const signingKeys = createRotatingSigningKeyProvider(env['OIDC_SIGNING_KEY_ID'] ?? 'app-hono-rs256-key', readSigningKey(env));
  const operatorToken = env['APP_OPERATOR_TOKEN'];
  if (operatorToken) {
    app.route('/operator', createOperatorApp(db, operatorToken, signingKeys.rotateSigningKey));
  }

  const googleClientId = env['GOOGLE_CLIENT_ID'];
  applyOidc(app, {
    config: {
      issuer,
      allowNonPkceAuthorizationCodeFlow: env['OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW'] === '1',
      allowUnsignedRequestObject: env['OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT'] === '1',
      ...readClientJwksUri(env),
      ...readRequestUri(env),
      ...readOAuthProfile(env),
      ...(googleClientId ? { googleLogin: { clientId: googleClientId } } : {}),
    },
    signingKeyProvider: signingKeys.signingKeyProvider,
    acrResolver: echoRequestedAcr,
    dynamicClientRegistration: readDynamicClientRegistration(env),
    corsOrigins: issuer,
  });
  return app;
}

function applyCrossAppAccess(env: Environment, db: ReturnType<typeof createDatabase>): void {
  const settings = readCrossAppAccess(env);
  if (settings.allowedAudiences.length > 0) {
    idJagConfig.allowedAudiences = settings.allowedAudiences;
  }
  if (settings.trustedIdentityProvider) {
    idJagConfig.trustedIdentityProviders = [settings.trustedIdentityProvider];
  }
  if (settings.allowActorTokens) {
    idJagConfig.allowActorTokens = true;
  }
  if (settings.actorTokenResolver === 'access-token') {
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

function applyWagDraft02(env: Environment): void {
  const registrations = readWagDraft02Registrations(env);
  if (registrations.length > 0) {
    wagDraft02Config.registrations = registrations.map(({ permissions, ...registration }) => ({
      ...registration,
      permissions: () => permissions,
    }));
  }
}
