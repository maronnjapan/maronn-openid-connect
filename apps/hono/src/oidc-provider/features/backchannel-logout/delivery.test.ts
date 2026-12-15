import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import { decodeJwt, es256Key, verifiesWith } from '../../../test-support/token.js';
import { createProviderConfig, type ProviderConfig, type RegisteredClient } from '../../config.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import type { SessionEndedInput } from '../feature.js';
import { backchannelLogoutConfig } from './config.js';
import { notifyBackchannelLogout, sendLogoutRequest } from './delivery.js';

const LOGOUT_URI = 'https://rp.example.com/backchannel_logout';
const LOGOUT_TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJhbGljZSJ9.c2lnbmF0dXJl';

/** A fetch that answers every request with the status, and records the requests. */
function answering(status: number) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status }));
}

/** The settings and the fetch sendLogoutRequest() reads. */
function sendingDeps(outboundFetch: typeof fetch | undefined, config: Partial<ProviderConfig> = {}) {
  return { config: createProviderConfig({ issuer: TEST_ISSUER, ...config }), outboundFetch };
}

/** The lines console.warn was called with. */
function warningsOf(warn: { mock: { calls: unknown[][] } }): string[] {
  return warn.mock.calls.map((call) => String(call[0]));
}

afterEach(() => {
  vi.restoreAllMocks();
  backchannelLogoutConfig.requestTimeoutMs = 5000;
});

describe('sendLogoutRequest', () => {
  // Back-Channel Logout 1.0 §2.5: a POST of application/x-www-form-urlencoded with logout_token only;
  // no redirect is followed and the request is aborted after the timeout (copied from core fetchRequestObjectByReference()).
  it('should POST the token as the only form parameter, without following redirects and with a timeout', async () => {
    const fetch = answering(200);

    const sent = await sendLogoutRequest(sendingDeps(fetch), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe(LOGOUT_URI);
    expect(fetch.mock.calls[0]![1]).toEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `logout_token=${LOGOUT_TOKEN}`,
      redirect: 'manual',
      signal: expect.any(AbortSignal),
    });
  });

  // Back-Channel Logout 1.0 §2.8: 200 OK, and 204 No Content of the frameworks that answer an empty 200 with it.
  it.each([200, 204])('should take HTTP %i as a logout of the RP', async (status) => {
    expect(await sendLogoutRequest(sendingDeps(answering(status)), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN })).toBe(true);
  });

  // Back-Channel Logout 1.0 §2.8: any other answer is a failure; a redirect is not followed. Only the host and the
  // status are logged: the token logs the End-User out wherever it is presented.
  it.each([400, 401, 500, 302])('should take HTTP %i as a failure and log the host and the status without the token', async (status) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const sent = await sendLogoutRequest(sendingDeps(answering(status)), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(false);
    expect(warningsOf(warn)).toEqual([
      `[oidc-provider] the back-channel logout request to rp.example.com was answered with HTTP ${status}`,
    ]);
  });

  // backchannelLogoutConfig.requestTimeoutMs: a slow RP holds the logout no longer than that.
  it('should give up on an RP that does not answer within requestTimeoutMs, and log the timeout', async () => {
    backchannelLogoutConfig.requestTimeoutMs = 20;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const hanging = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );

    const sent = await sendLogoutRequest(sendingDeps(hanging), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(false);
    expect(warningsOf(warn)).toEqual(['[oidc-provider] the back-channel logout request to rp.example.com failed (TimeoutError)']);
  });

  // A failure is logged by its name only: the message of a fetch error may carry the URL or more.
  it('should take a failed connection as a failure, log only the name of the error and not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = vi.fn(async () => {
      throw new TypeError(`fetch failed for ${LOGOUT_URI}?secret=1`);
    });

    const sent = await sendLogoutRequest(sendingDeps(failing), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(false);
    expect(warningsOf(warn)).toEqual(['[oidc-provider] the back-channel logout request to rp.example.com failed (TypeError)']);
  });

  // RFC 8725 §3.10 / the rule of a client jwks_uri: the OP never POSTs into its own network.
  it.each([
    ['http', 'http://rp.example.com/logout', 'rp.example.com'],
    ['localhost', 'https://localhost:8443/logout', 'localhost:8443'],
    ['a private address', 'https://192.168.1.10/logout', '192.168.1.10'],
    ['a link-local address', 'https://169.254.169.254/latest', '169.254.169.254'],
    ['userinfo', 'https://user:pass@rp.example.com/logout', 'rp.example.com'],
    ['a fragment', `${LOGOUT_URI}#frag`, 'rp.example.com'],
  ])('should send nothing to a URI with %s, and log its host', async (_name, uri, host) => {
    const fetch = answering(200);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const sent = await sendLogoutRequest(sendingDeps(fetch), { uri, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(warningsOf(warn)).toEqual([
      `[oidc-provider] did not send a back-channel logout request to ${host}: the backchannel_logout_uri is not an https URL of a public host without userinfo or a fragment`,
    ]);
  });

  // allowInsecureClientJwksUri: the switch of the jwks_uri fetches lets a local RP be reached in development.
  it('should send to http and localhost when allowInsecureClientJwksUri is on', async () => {
    const fetch = answering(200);

    const sent = await sendLogoutRequest(sendingDeps(fetch, { allowInsecureClientJwksUri: true }), {
      uri: 'http://localhost:3001/backchannel_logout',
      logoutToken: LOGOUT_TOKEN,
    });

    expect(sent).toBe(true);
    expect(fetch.mock.calls[0]![0]).toBe('http://localhost:3001/backchannel_logout');
  });

  it('should send with the global fetch when the provider has no outboundFetch', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));

    const sent = await sendLogoutRequest(sendingDeps(undefined), { uri: LOGOUT_URI, logoutToken: LOGOUT_TOKEN });

    expect(sent).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

/**
 * The dependencies of a provider with an RS256 and an ES256 ID Token key whose
 * outboundFetch is the given fetch, and the clients alice's session logged
 * into: rp-1 and rp-2 registered a backchannel_logout_uri (rp-2 signs its ID
 * Tokens with ES256), rp-3 none, and rp-gone is no longer registered.
 */
async function notifyingDeps(outboundFetch: typeof fetch, clients: RegisteredClient[] = []) {
  const db = createEmptyDatabase();
  for (const client of [
    { clientId: 'rp-1', redirectUris: ['https://rp-1.example.com/callback'], backchannelLogoutUri: 'https://rp-1.example.com/bc' },
    {
      clientId: 'rp-2',
      redirectUris: ['https://rp-2.example.com/callback'],
      backchannelLogoutUri: 'https://rp-2.example.com/bc',
      idTokenSignedResponseAlg: 'ES256' as const,
    },
    { clientId: 'rp-3', redirectUris: ['https://rp-3.example.com/callback'] },
    ...clients,
  ]) {
    await registerClient(db, client);
  }
  const { deps } = await providerDependencies({
    db,
    options: { signingKeyProvider: staticKeyProvider(await rs256Key(), await es256Key()), outboundFetch },
  });
  return deps;
}

const ENDED: SessionEndedInput = {
  sessionId: 'session-1',
  sid: 'sid-of-session-1',
  subject: 'alice',
  clientIds: ['rp-1', 'rp-2', 'rp-3', 'rp-gone'],
};

/** The logout_token of the form body of a recorded request. */
function logoutTokenOf(init: RequestInit | undefined): string {
  return new URLSearchParams(String(init?.body)).get('logout_token') ?? '';
}

describe('notifyBackchannelLogout', () => {
  // Back-Channel Logout 1.0 §2.3 / §2.4: one Logout Token per client of the session that registered a
  // backchannel_logout_uri, with its client_id as aud, the End-User as sub and the sid of the ID Tokens.
  it('should POST one Logout Token to each client of the session that registered a backchannel_logout_uri', async () => {
    const fetch = answering(200);
    const deps = await notifyingDeps(fetch);

    await notifyBackchannelLogout(deps, ENDED);
    const sent = fetch.mock.calls.map(([uri, init]) => ({ uri, payload: decodeJwt(logoutTokenOf(init)).payload }));

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sent.map(({ uri }) => uri).sort()).toEqual(['https://rp-1.example.com/bc', 'https://rp-2.example.com/bc']);
    for (const { uri, payload } of sent) {
      expect(payload).toMatchObject({
        iss: TEST_ISSUER,
        aud: uri === 'https://rp-1.example.com/bc' ? 'rp-1' : 'rp-2',
        sub: 'alice',
        sid: 'sid-of-session-1',
      });
    }
  });

  // Back-Channel Logout 1.0 §2.4: signed like the ID Tokens of each client (id_token_signed_response_alg).
  it('should sign the token of each client with the key of its ID Tokens', async () => {
    const fetch = answering(200);
    const deps = await notifyingDeps(fetch);

    await notifyBackchannelLogout(deps, ENDED);
    const tokens = new Map(fetch.mock.calls.map(([uri, init]) => [String(uri), logoutTokenOf(init)]));
    const rp1 = tokens.get('https://rp-1.example.com/bc') ?? '';
    const rp2 = tokens.get('https://rp-2.example.com/bc') ?? '';

    expect(decodeJwt(rp1).header).toMatchObject({ alg: 'RS256', typ: 'logout+jwt' });
    expect(decodeJwt(rp2).header).toMatchObject({ alg: 'ES256', typ: 'logout+jwt' });
    expect(await verifiesWith(rp1, await rs256Key())).toBe(true);
    expect(await verifiesWith(rp2, await es256Key())).toBe(true);
  });

  // A slow RP must not add its wait to the others': every request starts before any of them is answered.
  it('should send the requests in parallel', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      await gate;
      return new Response(null, { status: 200 });
    });
    const deps = await notifyingDeps(fetch);

    const notifying = notifyBackchannelLogout(deps, ENDED);
    await vi.waitFor(() => {
      if (fetch.mock.calls.length < 2) throw new Error('waiting for the second request');
    });
    const startedBeforeAnyAnswer = fetch.mock.calls.length;
    release();
    await notifying;

    expect(startedBeforeAnyAnswer).toBe(2);
  });

  // Back-Channel Logout 1.0 §2.8 leaves a failed request to the OP: the logout goes on, nothing is retried.
  it('should go on with the other clients when one request fails, and neither throw nor retry', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === 'https://rp-1.example.com/bc') throw new TypeError('fetch failed');
      return new Response(null, { status: 500 });
    });
    const deps = await notifyingDeps(fetch);

    await expect(notifyBackchannelLogout(deps, ENDED)).resolves.toBeUndefined();

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(warningsOf(warn).sort()).toEqual([
      '[oidc-provider] the back-channel logout request to rp-1.example.com failed (TypeError)',
      '[oidc-provider] the back-channel logout request to rp-2.example.com was answered with HTTP 500',
    ]);
  });

  // A client whose ID Token alg has no key gets no ID Token either; the others are still told.
  it('should log a client it cannot sign a token for and still notify the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = answering(200);
    const deps = await notifyingDeps(fetch);

    await notifyBackchannelLogout({ ...deps, idTokenSigningKeys: [await rs256Key()] }, ENDED);

    expect(fetch.mock.calls.map(([uri]) => uri)).toEqual(['https://rp-1.example.com/bc']);
    expect(warningsOf(warn)).toEqual(['[oidc-provider] could not send a back-channel logout request to rp-2.example.com (Error)']);
  });

  it('should log a client it cannot look up and still notify the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = answering(200);
    const deps = await notifyingDeps(fetch);
    const clientResolver = {
      findClient: async (clientId: string) => {
        if (clientId === 'rp-2') throw new Error('the database is down');
        return deps.clientResolver.findClient(clientId);
      },
    };

    await notifyBackchannelLogout({ ...deps, clientResolver }, ENDED);

    expect(fetch.mock.calls.map(([uri]) => uri)).toEqual(['https://rp-1.example.com/bc']);
    expect(warningsOf(warn)).toEqual(['[oidc-provider] could not send a back-channel logout request (Error)']);
  });

  it('should send nothing when no client of the session registered a backchannel_logout_uri', async () => {
    const fetch = answering(200);
    const deps = await notifyingDeps(fetch);

    await notifyBackchannelLogout(deps, { ...ENDED, clientIds: ['rp-3', 'rp-gone'] });

    expect(fetch).not.toHaveBeenCalled();
  });

  // A client registered through POST /register keeps backchannel_logout_uri in its registration metadata.
  it('should notify a client that has backchannel_logout_uri in its registration metadata', async () => {
    const fetch = answering(204);
    const dynamic = {
      clientId: 'rp-dcr',
      redirectUris: ['https://rp-dcr.example.com/callback'],
      registrationMetadata: { backchannel_logout_uri: 'https://rp-dcr.example.com/bc' },
    } as RegisteredClient;
    const deps = await notifyingDeps(fetch, [dynamic]);

    await notifyBackchannelLogout(deps, { ...ENDED, clientIds: ['rp-dcr'] });

    expect(fetch.mock.calls.map(([uri]) => uri)).toEqual(['https://rp-dcr.example.com/bc']);
  });
});
