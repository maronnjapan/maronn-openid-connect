import { ClientJwksUriError, type ClientKeyResolver, type JwkSet } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../test-support/context.js';
import {
  OTHER_CERTIFICATE,
  OTHER_CERTIFICATE_THUMBPRINT,
  PKI_CERTIFICATE_CLIENT_ID,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  SELF_SIGNED_CERTIFICATE_CLIENT_ID,
  certificateJwk,
  clientCertHeader,
  pkiCertificateClient,
  selfSignedCertificateClient,
} from '../../../test-support/mtls.js';
import { registerClient } from '../../db/memory/clients.js';
import * as certificateReader from './certificate.js';
import {
  SELF_SIGNED_CERTIFICATE_KEY_PURPOSE,
  SELF_SIGNED_TLS_CLIENT_AUTH_METHOD,
  TLS_CLIENT_AUTH_METHOD,
  authenticateMtlsClient,
  matchesRegisteredCertificate,
  presentsRegisteredCertificate,
  registeredCertificateThumbprintOf,
} from './client-auth.js';

const CLIENT_ID = SELF_SIGNED_CERTIFICATE_CLIENT_ID;

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Stand in for a TLS terminator that validates the chain of every client
 * certificate: readClientCertificate() says chainVerified true, as a project
 * that uses tls_client_auth changes it to.
 */
function validateEveryChain(): void {
  const read = certificateReader.readClientCertificate;
  vi.spyOn(certificateReader, 'readClientCertificate').mockImplementation(async (input) => {
    const certificate = await read(input);
    return certificate === undefined ? undefined : { ...certificate, chainVerified: true };
  });
}

/** The values of a request that presents the certificate (DER in base64) in its Client-Cert header. */
function requestWith(certificate: string) {
  return { clientCert: clientCertHeader(certificate), dpop: null };
}

/** A ClientKeyResolver that answers every lookup from answer, and records the lookups. */
function recordingKeyResolver(answer: (hintKid: string | undefined) => JwkSet | Promise<JwkSet>) {
  const lookups: Array<{ clientId: string; purpose: string; kid: string | undefined }> = [];
  const resolver: ClientKeyResolver = {
    async findClientKeys(clientId, purpose, hint) {
      lookups.push({ clientId, purpose, kid: hint?.kid });
      return answer(hint?.kid);
    },
  };
  return { resolver, lookups };
}

describe('SELF_SIGNED_TLS_CLIENT_AUTH_METHOD', () => {
  // RFC 8705 §2.2.1: the token_endpoint_auth_method value.
  it('should be the registered token_endpoint_auth_method value', () => {
    expect(SELF_SIGNED_TLS_CLIENT_AUTH_METHOD).toBe('self_signed_tls_client_auth');
  });
});

describe('TLS_CLIENT_AUTH_METHOD', () => {
  // RFC 8705 §2.1.1: the token_endpoint_auth_method value.
  it('should be the registered token_endpoint_auth_method value', () => {
    expect(TLS_CLIENT_AUTH_METHOD).toBe('tls_client_auth');
  });
});

describe('SELF_SIGNED_CERTIFICATE_KEY_PURPOSE', () => {
  it('should be the purpose a client registers its certificates with', () => {
    expect(SELF_SIGNED_CERTIFICATE_KEY_PURPOSE).toBe('self_signed_tls_client_auth');
  });
});

describe('authenticateMtlsClient', () => {
  // RFC 8705 §2.2: authenticated when the presented certificate matches one of the registered certificates.
  it('should authenticate a client that presents the certificate it registered', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toEqual({ clientId: CLIENT_ID, method: 'self_signed_tls_client_auth' });
  });

  it('should authenticate a client that presents the second of two certificates it registered', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE, OTHER_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toEqual({ clientId: CLIENT_ID, method: 'self_signed_tls_client_auth' });
  });

  it('should give no authentication for a certificate the client did not register', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it('should give no authentication for a request without a client certificate', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, { clientCert: null, dpop: null }, CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it('should give no authentication for a Client-Cert header that is not a certificate', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, { clientCert: RFC9440_CERTIFICATE, dpop: null }, CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it('should give no authentication for a client that registered no key with x5c', async () => {
    const { deps, db } = await providerDependencies();
    const { x5c: _x5c, ...keyWithoutCertificate } = certificateJwk(RFC9440_CERTIFICATE);
    await registerClient(
      db,
      selfSignedCertificateClient([], { keys: { self_signed_tls_client_auth: { keys: [keyWithoutCertificate] } } }),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  // The certificates of another purpose are not the certificates of the client.
  it('should give no authentication for a certificate registered with the private_key_jwt purpose only', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(
      db,
      selfSignedCertificateClient([], { keys: { private_key_jwt: { keys: [certificateJwk(RFC9440_CERTIFICATE)] } } }),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  // A client that did not register the method is not authenticated by a certificate, even one among its keys.
  it('should give no authentication for a client that did not register self_signed_tls_client_auth', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(
      db,
      selfSignedCertificateClient([RFC9440_CERTIFICATE], {
        clientSecret: 'client-secret-value',
        tokenEndpointAuthMethods: ['client_secret_basic'],
      }),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it('should authenticate a client that registered self_signed_tls_client_auth next to another method', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(
      db,
      selfSignedCertificateClient([RFC9440_CERTIFICATE], {
        tokenEndpointAuthMethods: ['private_key_jwt', 'self_signed_tls_client_auth'],
      }),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toEqual({ clientId: CLIENT_ID, method: 'self_signed_tls_client_auth' });
  });

  it('should give no authentication for a client that is not registered', async () => {
    const { deps } = await providerDependencies();

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), 'unknown-client');

    expect(mutualTls).toBeUndefined();
  });

  it.each([
    ['undefined', undefined],
    ['empty', ''],
  ])('should give no authentication when the client_id is %s', async (_name, clientId) => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), clientId);

    expect(mutualTls).toBeUndefined();
  });

  // The certificate of one client does not authenticate another client.
  it('should give no authentication for the certificate of another client', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));
    await registerClient(db, selfSignedCertificateClient([OTHER_CERTIFICATE], { clientId: 'mtls-client-2' }));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), 'mtls-client-2');

    expect(mutualTls).toBeUndefined();
  });

  // The chain is not validated: the reader of the Client-Cert header never says it was (RFC 8705 §2.2).
  it('should authenticate with a certificate whose chain no one verified', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([OTHER_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), CLIENT_ID);

    expect(mutualTls?.method).toBe('self_signed_tls_client_auth');
  });

  it('should read the client from the tokenClientResolver of the dependencies', async () => {
    const { deps } = await providerDependencies();
    const { resolver } = recordingKeyResolver(() => ({ keys: [certificateJwk(RFC9440_CERTIFICATE)] }));

    const mutualTls = await authenticateMtlsClient(
      {
        ...deps,
        clientKeyResolver: resolver,
        tokenClientResolver: {
          findClient: async (clientId) => ({ clientId, tokenEndpointAuthMethods: ['self_signed_tls_client_auth'] }),
        },
      },
      requestWith(RFC9440_CERTIFICATE),
      'resolved-client',
    );

    expect(mutualTls).toEqual({ clientId: 'resolved-client', method: 'self_signed_tls_client_auth' });
  });
});

describe('authenticateMtlsClient of a client registered with tls_client_auth', () => {
  const PKI_CLIENT_ID = PKI_CERTIFICATE_CLIENT_ID;

  // RFC 8705 §2.1 / §2.1.2: authenticated when a subject alternative name of a validated certificate is the registered subject.
  it.each([
    ['tlsClientAuthSanDns', { tlsClientAuthSanDns: 'client.example.com' }],
    ['tlsClientAuthSanUri', { tlsClientAuthSanUri: 'https://client.example.com/id' }],
    ['tlsClientAuthSanIp', { tlsClientAuthSanIp: '192.0.2.10' }],
    ['tlsClientAuthSanIp in another spelling of the IPv6 address', { tlsClientAuthSanIp: '2001:DB8:0:0:0:0:0:1' }],
    ['tlsClientAuthSanEmail', { tlsClientAuthSanEmail: 'client@example.com' }],
  ])('should authenticate a client whose %s is a name of the validated certificate', async (_name, subject) => {
    validateEveryChain();
    const { deps, db } = await providerDependencies();
    await registerClient(db, pkiCertificateClient(subject));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

    expect(mutualTls).toEqual({ clientId: PKI_CLIENT_ID, method: 'tls_client_auth' });
  });

  // RFC 8705 §2.1: the method relies on a validated chain, and the reader of the Client-Cert header cannot tell.
  it('should give no authentication with the reader as generated, although the certificate has the registered subject', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, pkiCertificateClient({ tlsClientAuthSanDns: 'client.example.com' }));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it.each([
    ['a subject the certificate does not have', { tlsClientAuthSanDns: 'other.example.com' }],
    ['the value of a name of another kind', { tlsClientAuthSanDns: 'client@example.com' }],
    ['no subject', {}],
    ['two subjects the certificate both has', { tlsClientAuthSanDns: 'client.example.com', tlsClientAuthSanEmail: 'client@example.com' }],
  ])('should give no authentication for a validated certificate when the client registered %s', async (_name, subject) => {
    validateEveryChain();
    const { deps, db } = await providerDependencies();
    await registerClient(db, pkiCertificateClient(subject));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  it('should give no authentication for a request without a client certificate', async () => {
    validateEveryChain();
    const { deps, db } = await providerDependencies();
    await registerClient(db, pkiCertificateClient({ tlsClientAuthSanDns: 'client.example.com' }));

    const mutualTls = await authenticateMtlsClient(deps, { clientCert: null, dpop: null }, PKI_CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  // The subject is compared only for a client that registered the method.
  it('should give no authentication for a client that has a subject and did not register tls_client_auth', async () => {
    validateEveryChain();
    const { deps, db } = await providerDependencies();
    await registerClient(
      db,
      pkiCertificateClient({ tlsClientAuthSanDns: 'client.example.com' }, { clientSecret: 'client-secret-value', tokenEndpointAuthMethods: ['client_secret_basic'] }),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2.2: a registered certificate authenticates a client of self_signed_tls_client_auth, not one of tls_client_auth.
  it('should give no authentication for a certificate the client registered in x5c when its chain was not validated', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(
      db,
      pkiCertificateClient(
        { tlsClientAuthSanDns: 'client.example.com' },
        { keys: { self_signed_tls_client_auth: { keys: [certificateJwk(OTHER_CERTIFICATE)] } } },
      ),
    );

    const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

    expect(mutualTls).toBeUndefined();
  });

  describe('registered next to self_signed_tls_client_auth', () => {
    const both = () =>
      pkiCertificateClient(
        { tlsClientAuthSanDns: 'client.example.com' },
        {
          tokenEndpointAuthMethods: ['tls_client_auth', 'self_signed_tls_client_auth'],
          keys: { self_signed_tls_client_auth: { keys: [certificateJwk(RFC9440_CERTIFICATE)] } },
        },
      );

    it('should authenticate with tls_client_auth for a validated certificate with the registered subject', async () => {
      validateEveryChain();
      const { deps, db } = await providerDependencies();
      await registerClient(db, both());

      const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

      expect(mutualTls).toEqual({ clientId: PKI_CLIENT_ID, method: 'tls_client_auth' });
    });

    it('should authenticate with self_signed_tls_client_auth for the registered certificate, whose subject is another', async () => {
      const { deps, db } = await providerDependencies();
      await registerClient(db, both());

      const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), PKI_CLIENT_ID);

      expect(mutualTls).toEqual({ clientId: PKI_CLIENT_ID, method: 'self_signed_tls_client_auth' });
    });

    it('should give no authentication for a certificate that is neither registered nor validated', async () => {
      const { deps, db } = await providerDependencies();
      await registerClient(db, both());

      const mutualTls = await authenticateMtlsClient(deps, requestWith(OTHER_CERTIFICATE), PKI_CLIENT_ID);

      expect(mutualTls).toBeUndefined();
    });
  });
});

describe('presentsRegisteredCertificate', () => {
  it('should read the keys of the self_signed_tls_client_auth purpose of the client', async () => {
    const { deps } = await providerDependencies();
    const { resolver, lookups } = recordingKeyResolver(() => ({ keys: [certificateJwk(RFC9440_CERTIFICATE)] }));

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      RFC9440_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(true);
    expect(lookups).toEqual([{ clientId: CLIENT_ID, purpose: 'self_signed_tls_client_auth', kid: undefined }]);
  });

  // RFC 8705 §2.2.2 / OIDC Core 1.0 §10.1.1: a rotated certificate of a jwks_uri is found by reading again.
  it('should read the keys again with the thumbprint as the kid hint when no certificate matches', async () => {
    const { deps } = await providerDependencies();
    const { resolver, lookups } = recordingKeyResolver((hintKid) => ({
      keys: [certificateJwk(hintKid === undefined ? RFC9440_CERTIFICATE : OTHER_CERTIFICATE)],
    }));

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      OTHER_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(true);
    expect(lookups).toEqual([
      { clientId: CLIENT_ID, purpose: 'self_signed_tls_client_auth', kid: undefined },
      { clientId: CLIENT_ID, purpose: 'self_signed_tls_client_auth', kid: OTHER_CERTIFICATE_THUMBPRINT },
    ]);
  });

  it('should return false when no certificate matches after reading again', async () => {
    const { deps } = await providerDependencies();
    const { resolver, lookups } = recordingKeyResolver(() => ({ keys: [certificateJwk(RFC9440_CERTIFICATE)] }));

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      OTHER_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(false);
    expect(lookups).toHaveLength(2);
  });

  it('should return false when the client registered no keys', async () => {
    const { deps } = await providerDependencies();
    const { resolver } = recordingKeyResolver(() => ({ keys: [] }));

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      RFC9440_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(false);
  });

  it('should return false when the jwks_uri of the client cannot be used', async () => {
    const { deps } = await providerDependencies();
    const { resolver } = recordingKeyResolver(() => {
      throw new ClientJwksUriError('the jwks_uri did not answer');
    });

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      RFC9440_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(false);
  });

  it('should throw an error of the resolver that is not about a jwks_uri', async () => {
    const { deps } = await providerDependencies();
    const failure = new Error('the database is down');
    const { resolver } = recordingKeyResolver(() => {
      throw failure;
    });

    await expect(
      presentsRegisteredCertificate({ ...deps, clientKeyResolver: resolver }, CLIENT_ID, RFC9440_CERTIFICATE_THUMBPRINT),
    ).rejects.toBe(failure);
  });
});

describe('matchesRegisteredCertificate', () => {
  it('should return true when the first certificate of a key has the thumbprint', async () => {
    const jwks = { keys: [certificateJwk(OTHER_CERTIFICATE), certificateJwk(RFC9440_CERTIFICATE)] };

    expect(await matchesRegisteredCertificate(jwks, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(true);
  });

  it('should return false when no key has a certificate with the thumbprint', async () => {
    const jwks = { keys: [certificateJwk(OTHER_CERTIFICATE)] };

    expect(await matchesRegisteredCertificate(jwks, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(false);
  });

  it('should return false for an empty JWK Set', async () => {
    expect(await matchesRegisteredCertificate({ keys: [] }, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(false);
  });

  // RFC 7517 §4.7: the first certificate is the one of the key; the rest certify it.
  it('should not match a certificate that is not the first of x5c', async () => {
    const jwks = { keys: [{ ...certificateJwk(OTHER_CERTIFICATE), x5c: [OTHER_CERTIFICATE, RFC9440_CERTIFICATE] }] };

    expect(await matchesRegisteredCertificate(jwks, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(false);
  });

  it('should skip a key without x5c and a key whose x5c cannot be read', async () => {
    const { x5c: _x5c, ...keyWithoutCertificate } = certificateJwk(RFC9440_CERTIFICATE);
    const jwks = {
      keys: [keyWithoutCertificate, { ...keyWithoutCertificate, x5c: ['not base64!'] }, certificateJwk(RFC9440_CERTIFICATE)],
    };

    expect(await matchesRegisteredCertificate(jwks, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(true);
  });

  // The key of the certificate is not compared with the other members of the JWK.
  it('should match a certificate whose key is not the key of the JWK', async () => {
    const jwks = { keys: [{ ...certificateJwk(OTHER_CERTIFICATE), x5c: [RFC9440_CERTIFICATE] }] };

    expect(await matchesRegisteredCertificate(jwks, RFC9440_CERTIFICATE_THUMBPRINT)).toBe(true);
  });
});

describe('registeredCertificateThumbprintOf', () => {
  // The same value as the x5t#S256 of a token bound to the certificate (RFC 8705 §3.1).
  it('should return the SHA-256 of the DER of the first certificate of x5c, base64url without padding', async () => {
    expect(await registeredCertificateThumbprintOf(certificateJwk(RFC9440_CERTIFICATE))).toBe(RFC9440_CERTIFICATE_THUMBPRINT);
  });

  it('should return the thumbprint of the first certificate of a chain', async () => {
    const key = { ...certificateJwk(OTHER_CERTIFICATE), x5c: [OTHER_CERTIFICATE, RFC9440_CERTIFICATE] };

    expect(await registeredCertificateThumbprintOf(key)).toBe(OTHER_CERTIFICATE_THUMBPRINT);
  });

  it.each([
    ['no x5c', undefined],
    ['an empty x5c', []],
    ['a first certificate that is not base64', ['not base64!']],
    ['an empty first certificate', ['']],
  ])('should return undefined for a key with %s', async (_name, x5c) => {
    const { x5c: _x5c, ...keyWithoutCertificate } = certificateJwk(RFC9440_CERTIFICATE);
    const key = x5c === undefined ? keyWithoutCertificate : { ...keyWithoutCertificate, x5c };

    expect(await registeredCertificateThumbprintOf(key)).toBeUndefined();
  });
});
