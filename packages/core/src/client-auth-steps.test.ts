/**
 * クライアント認証（OAuth 2.1 §2.3 / OIDC Core 1.0 §9）の
 * 機能単位ステップ関数のテスト。
 *
 * CLI 生成コードはこれらのステップを個別に呼び出して、利用者が認証方式を
 * 差し替えたり検証を消したりできるようにする。ステップごとの網羅的な振る舞いは
 * client-auth.test.ts が担保し、本ファイルは client-auth.test.ts が扱わない
 * ステップ関数のケースと、ステップを構成する部品関数の入出力を固定する。
 */
import { describe, it, expect } from 'vitest';
import {
  extractClientCredentials,
  validateClientAuthMethod,
  verifyClientSecret,
  parseBasicClientCredentials,
  validateSingleClientAuthMethod,
  validateClientIdConsistency,
  requireClientId,
  selectPresentedClientAuthMethod,
  selectRegisteredClientAuthMethods,
  isPublicTokenClient,
  requireClientSecret,
  validateClientAuthMethodAllowed,
  verifyClientSecretValue,
  hashClientSecret,
  verifyClientSecretHash,
  isMutualTlsClientAuthMethod,
  selectMutualTlsClientAuthMethod,
} from './client-auth.js';
import { TokenError, TokenErrorCode } from './token-error.js';
import type { TokenClientInfo } from './token-request.js';

const confidentialClient: TokenClientInfo = {
  clientId: 'client123',
  clientSecret: 'secret',
  tokenEndpointAuthMethods: ['client_secret_basic'],
};

const publicClient: TokenClientInfo = {
  clientId: 'public-client',
  tokenEndpointAuthMethods: ['none'],
};

function basicHeader(clientId: string, clientSecret: string): string {
  return `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
}

/** 同期ステップが投げた TokenError を取り出す（投げなければ undefined） */
function captureError(fn: () => unknown): TokenError | undefined {
  try {
    fn();
    return undefined;
  } catch (e) {
    return e as TokenError;
  }
}

/** 非同期ステップが投げた TokenError を取り出す（投げなければ undefined） */
async function captureAsyncError(
  fn: () => Promise<unknown>,
): Promise<TokenError | undefined> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    return e as TokenError;
  }
}

describe('extractClientCredentials', () => {
  it('should extract credentials from the Authorization Basic header', () => {
    const result = extractClientCredentials({
      params: {},
      authorizationHeader: basicHeader('client123', 'secret'),
    });

    expect(result).toEqual({
      clientId: 'client123',
      clientSecret: 'secret',
      method: 'client_secret_basic',
    });
  });

  it('should form-urldecode the Basic credentials', () => {
    const result = extractClientCredentials({
      params: {},
      authorizationHeader: `Basic ${btoa('client%20id:sec%2Bret')}`,
    });

    expect(result).toEqual({
      clientId: 'client id',
      clientSecret: 'sec+ret',
      method: 'client_secret_basic',
    });
  });

  it('should extract credentials from the request body', () => {
    const result = extractClientCredentials({
      params: { client_id: 'client123', client_secret: 'secret' },
      authorizationHeader: '',
    });

    expect(result).toEqual({
      clientId: 'client123',
      clientSecret: 'secret',
      method: 'client_secret_post',
    });
  });

  it('should report method none when only client_id is presented', () => {
    const result = extractClientCredentials({
      params: { client_id: 'public-client' },
      authorizationHeader: '',
    });

    expect(result).toEqual({
      clientId: 'public-client',
      clientSecret: undefined,
      method: 'none',
    });
  });

  // RFC 6749 §3.2: Parameters sent without a value MUST be treated as if they
  // were omitted from the request. 空文字列の client_secret は未提示として扱う。
  it('should treat an empty client_secret field as absent for a public client', () => {
    const result = extractClientCredentials({
      params: { client_id: 'public-client', client_secret: '' },
      authorizationHeader: '',
    });

    expect(result).toEqual({
      clientId: 'public-client',
      clientSecret: undefined,
      method: 'none',
    });
  });

  // RFC 6749 §2.3: 空の client_secret は資格情報を運ばないため
  // 「もう一つの認証方式」に当たらず、多重方式の invalid_request にしない。
  it('should not reject Basic authentication combined with an empty client_secret field', () => {
    const result = extractClientCredentials({
      params: { client_secret: '' },
      authorizationHeader: basicHeader('client123', 'secret'),
    });

    expect(result).toEqual({
      clientId: 'client123',
      clientSecret: 'secret',
      method: 'client_secret_basic',
    });
  });

  // 空文字列の client_secret 単独（client_id なし）は何も提示していないのと同じ。
  // RFC 6749 §4.1.3: 未認証クライアントも client_id を送らなければならない。
  it('should require a client identifier when only an empty client_secret is sent', () => {
    const error = captureError(() =>
      extractClientCredentials({
        params: { client_secret: '' },
        authorizationHeader: '',
      }),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    expect(error?.errorDescription).toBe('Client authentication required');
  });

  // confidential client が空の client_secret を送った場合は method 'none' の未提示となり、
  // 後段 validateClientAuthMethod が「方式不一致」ではなく「認証必須」で拒否する。
  it('should still require authentication when a confidential client sends an empty client_secret', () => {
    const presented = extractClientCredentials({
      params: { client_id: 'client123', client_secret: '' },
      authorizationHeader: '',
    });

    expect(presented).toEqual({
      clientId: 'client123',
      clientSecret: undefined,
      method: 'none',
    });

    const error = captureError(() =>
      validateClientAuthMethod(confidentialClient, presented),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    expect(error?.errorDescription).toBe('Client authentication required');
  });
});

describe('validateClientAuthMethod', () => {
  it('should reject a confidential client that presents no secret', () => {
    const error = captureError(() =>
      validateClientAuthMethod(confidentialClient, {
        clientId: 'client123',
        clientSecret: undefined,
        method: 'none',
      }),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    expect(error?.errorDescription).toBe('Client authentication required');
  });

  it('should reject a confidential client that presents an empty secret', () => {
    const error = captureError(() =>
      validateClientAuthMethod(confidentialClient, {
        clientId: 'client123',
        clientSecret: '',
        method: 'client_secret_post',
      }),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.errorDescription).toBe('Client authentication required');
  });
});

describe('verifyClientSecret', () => {
  it('should skip verification for a public client', async () => {
    const error = await captureAsyncError(() => verifyClientSecret(publicClient, undefined));

    expect(error).toBeUndefined();
  });

  it('should reject a confidential client with no presented secret', async () => {
    const error = await captureAsyncError(() =>
      verifyClientSecret(confidentialClient, undefined),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    expect(error?.errorDescription).toBe('Client authentication failed');
  });

  // OIDC Core 1.0 §9: a private_key_jwt client has no secret, so the secret
  // check cannot stand in for the verification of its client assertion.
  it('should reject a private_key_jwt client that registered no secret', async () => {
    const error = await captureAsyncError(() =>
      verifyClientSecret({ tokenEndpointAuthMethods: ['private_key_jwt'] }, undefined),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    expect(error?.errorDescription).toBe('Client authentication failed');
  });

  describe('hashed client secret', () => {
    // SHA-256 of "secret", base64url without padding.
    const hashedClient: TokenClientInfo = {
      clientId: 'client123',
      clientSecretHash: 'K7gNU3sdo-OL0wNhqoVWhr3g6s1xYv72ol_pe_Unols',
      tokenEndpointAuthMethods: ['client_secret_basic'],
    };

    it('should accept the secret whose hash is registered', async () => {
      const error = await captureAsyncError(() => verifyClientSecret(hashedClient, 'secret'));

      expect(error).toBeUndefined();
    });

    it('should reject a secret whose hash is not registered', async () => {
      const error = await captureAsyncError(() => verifyClientSecret(hashedClient, 'wrong'));

      expect(error).toBeInstanceOf(TokenError);
      expect(error?.error).toBe(TokenErrorCode.InvalidClient);
      expect(error?.errorDescription).toBe('Client authentication failed');
    });

    // The registered hash takes precedence: a plaintext clientSecret left on the
    // same client is not a second way in.
    it('should ignore clientSecret when clientSecretHash is registered', async () => {
      const error = await captureAsyncError(() =>
        verifyClientSecret({ ...hashedClient, clientSecret: 'plaintext' }, 'plaintext'),
      );

      expect(error).toBeInstanceOf(TokenError);
      expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    });
  });
});

describe('parseBasicClientCredentials', () => {
  // RFC 6749 §2.3.1: credentials are form-urlencoded before Base64 encoding
  it('should decode form-urlencoded credentials', () => {
    expect(parseBasicClientCredentials(`Basic ${btoa('a%3Ab:c+d')}`)).toEqual({
      clientId: 'a:b',
      clientSecret: 'c d',
    });
  });

  it('should return null for invalid base64', () => {
    expect(parseBasicClientCredentials('Basic !!!')).toBeNull();
  });

  it('should return null for another scheme', () => {
    expect(parseBasicClientCredentials('Bearer abc')).toBeNull();
  });
});

describe('validateSingleClientAuthMethod', () => {
  it('should accept Basic without a body secret', () => {
    expect(validateSingleClientAuthMethod(true, undefined)).toBeUndefined();
  });

  it('should reject Basic combined with a body secret', () => {
    expect(() => validateSingleClientAuthMethod(true, 'secret')).toThrow(
      expect.objectContaining({ error: 'invalid_request' }),
    );
  });
});

describe('validateClientIdConsistency', () => {
  it('should accept an omitted body client_id', () => {
    expect(validateClientIdConsistency(undefined, 'client-1')).toBeUndefined();
  });

  it('should reject a body client_id different from Basic', () => {
    expect(() => validateClientIdConsistency('client-2', 'client-1')).toThrow(
      'client_id in request body does not match the Authorization header',
    );
  });
});

describe('requireClientId', () => {
  it('should return the client_id', () => {
    expect(requireClientId('client-1')).toBe('client-1');
  });

  // RFC 6749 §4.1.3: an unauthenticated client must still send client_id
  it('should reject a missing client_id with invalid_client', () => {
    expect(() => requireClientId(undefined)).toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication required',
      }),
    );
  });
});

describe('selectPresentedClientAuthMethod', () => {
  it('should select client_secret_basic when Basic is used', () => {
    expect(selectPresentedClientAuthMethod({ hasBasicHeader: true, hasClientSecret: true })).toBe(
      'client_secret_basic',
    );
  });

  it('should select client_secret_post for a body secret', () => {
    expect(selectPresentedClientAuthMethod({ hasBasicHeader: false, hasClientSecret: true })).toBe(
      'client_secret_post',
    );
  });

  it('should select none without a secret', () => {
    expect(selectPresentedClientAuthMethod({ hasBasicHeader: false, hasClientSecret: false })).toBe(
      'none',
    );
  });
});

describe('selectRegisteredClientAuthMethods', () => {
  // OIDC Core 1.0 §9 / RFC 7591 §2: the default is client_secret_basic
  it('should default to client_secret_basic when no method is registered', () => {
    expect(selectRegisteredClientAuthMethods({})).toEqual(['client_secret_basic']);
  });

  it('should return the registered methods', () => {
    expect(
      selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'] }),
    ).toEqual(['client_secret_basic', 'client_secret_post']);
  });

  it('should return none for a public client', () => {
    expect(selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['none'] })).toEqual(['none']);
  });

  // An empty list registers no method, so no request can authenticate.
  it('should return no method for an empty list', () => {
    expect(selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: [] })).toEqual([]);
  });

  // RFC 6749 §2.1: none makes the client public, so it cannot sit next to a
  // method that authenticates.
  it('should reject none listed together with another method', () => {
    expect(() =>
      selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['none', 'client_secret_post'] }),
    ).toThrow(new Error('tokenEndpointAuthMethods must not list none together with another method'));
  });
});

describe('isPublicTokenClient', () => {
  // OAuth 2.1 §2.4 / RFC 7591 §2: token_endpoint_auth_method none is a public client.
  it('should treat a client registered with none as public', () => {
    expect(isPublicTokenClient({ tokenEndpointAuthMethods: ['none'] })).toBe(true);
  });

  it('should treat a client without registered methods as confidential', () => {
    expect(isPublicTokenClient({})).toBe(false);
  });

  it('should treat a client registered with secret methods as confidential', () => {
    expect(
      isPublicTokenClient({ tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'] }),
    ).toBe(false);
  });
});

describe('requireClientSecret', () => {
  it('should return the client_secret', () => {
    expect(requireClientSecret('secret')).toBe('secret');
  });

  it('should reject a missing client_secret with invalid_client', () => {
    expect(() => requireClientSecret(undefined)).toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication required',
      }),
    );
  });
});

describe('validateClientAuthMethodAllowed', () => {
  it('should accept a method the client registered', () => {
    expect(
      validateClientAuthMethodAllowed('client_secret_post', ['client_secret_basic', 'client_secret_post']),
    ).toBeUndefined();
  });

  it('should reject a method the client did not register', () => {
    expect(() =>
      validateClientAuthMethodAllowed('client_secret_post', ['client_secret_basic']),
    ).toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication method is not registered for the client',
      }),
    );
  });
});

describe('verifyClientSecretValue', () => {
  it('should accept the registered secret', async () => {
    await expect(verifyClientSecretValue('secret', 'secret')).resolves.toBeUndefined();
  });

  it('should reject a different secret', async () => {
    await expect(verifyClientSecretValue('wrong', 'secret')).rejects.toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication failed',
      }),
    );
  });

  // OIDC Core 1.0 §9: a private_key_jwt client registers no secret and
  // presents none, and validateClientAuthMethod does not ask it for one.
  // Nothing matching nothing must not authenticate it.
  it('should reject a missing secret when no secret is registered', async () => {
    await expect(verifyClientSecretValue(undefined, undefined)).rejects.toThrow(
      expect.objectContaining({ error: 'invalid_client', errorDescription: 'Client authentication failed' }),
    );
  });

  it('should reject an empty secret when an empty secret is registered', async () => {
    await expect(verifyClientSecretValue('', '')).rejects.toThrow(
      expect.objectContaining({ error: 'invalid_client', errorDescription: 'Client authentication failed' }),
    );
  });
});

describe('hashClientSecret', () => {
  it('should return the base64url SHA-256 digest of the secret without padding', async () => {
    expect(await hashClientSecret('secret')).toBe('K7gNU3sdo-OL0wNhqoVWhr3g6s1xYv72ol_pe_Unols');
  });
});

// OAuth 2.1 §7.4.1 / RFC 6749 §10.10: a secret registered as a hash is still
// compared in constant time, on the hash of the presented secret.
describe('verifyClientSecretHash', () => {
  const registeredHash = 'K7gNU3sdo-OL0wNhqoVWhr3g6s1xYv72ol_pe_Unols';

  it('should accept the secret that hashes to the registered hash', async () => {
    await expect(verifyClientSecretHash('secret', registeredHash)).resolves.toBeUndefined();
  });

  it('should reject a secret that hashes to another value', async () => {
    await expect(verifyClientSecretHash('wrong', registeredHash)).rejects.toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication failed',
      }),
    );
  });

  // SHA-256 of the empty string: a missing secret must not match a hash that
  // was registered for an empty one.
  it('should reject a missing secret even against the hash of an empty secret', async () => {
    await expect(
      verifyClientSecretHash(undefined, '47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU'),
    ).rejects.toThrow(
      expect.objectContaining({
        error: 'invalid_client',
        errorDescription: 'Client authentication failed',
      }),
    );
  });
});

// OIDC Core 1.0 §9 / RFC 7521 §4.2 / RFC 7523 §2.2: private_key_jwt
describe('private_key_jwt credentials', () => {
  const JWT_BEARER = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
  /** An unsigned-looking assertion whose payload names pkjwt-client as sub; only its sub is read here. */
  const assertion = `${btoa(JSON.stringify({ alg: 'RS256' })).replace(/=+$/, '')}.${btoa(JSON.stringify({ sub: 'pkjwt-client' })).replace(/=+$/, '')}.c2ln`;
  const pkjwtClient: TokenClientInfo = { clientId: 'pkjwt-client', tokenEndpointAuthMethods: ['private_key_jwt'] };

  describe('extractClientCredentials', () => {
    it('should return private_key_jwt with the assertion and the body client_id', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'pkjwt-client', client_assertion_type: JWT_BEARER, client_assertion: assertion },
          authorizationHeader: '',
        }),
      ).toEqual({ clientId: 'pkjwt-client', clientAssertion: assertion, method: 'private_key_jwt' });
    });

    // RFC 7521 §4.2: client_id is optional; the subject of the assertion names the client.
    it('should take the client_id from the sub of the assertion when the body has none', () => {
      expect(
        extractClientCredentials({
          params: { client_assertion_type: JWT_BEARER, client_assertion: assertion },
          authorizationHeader: '',
        }),
      ).toEqual({ clientId: 'pkjwt-client', clientAssertion: assertion, method: 'private_key_jwt' });
    });

    // OAuth 2.1 §2.3: one method per request.
    it('should reject an assertion sent with a client_secret with invalid_request', () => {
      expect(() =>
        extractClientCredentials({
          params: { client_id: 'pkjwt-client', client_secret: 's', client_assertion_type: JWT_BEARER, client_assertion: assertion },
          authorizationHeader: '',
        }),
      ).toThrowError(expect.objectContaining({ error: TokenErrorCode.InvalidRequest }));
    });

    it('should reject an assertion sent with a Basic header with invalid_request', () => {
      expect(() =>
        extractClientCredentials({
          params: { client_assertion_type: JWT_BEARER, client_assertion: assertion },
          authorizationHeader: `Basic ${btoa('pkjwt-client:s')}`,
        }),
      ).toThrowError(expect.objectContaining({ error: TokenErrorCode.InvalidRequest }));
    });

    it('should reject a client_assertion without client_assertion_type with invalid_request', () => {
      expect(() =>
        extractClientCredentials({ params: { client_id: 'pkjwt-client', client_assertion: assertion }, authorizationHeader: '' }),
      ).toThrowError(
        expect.objectContaining({
          error: TokenErrorCode.InvalidRequest,
          errorDescription: 'client_assertion_type and client_assertion must be sent together',
        }),
      );
    });

    it('should reject an unsupported client_assertion_type with invalid_client', () => {
      expect(() =>
        extractClientCredentials({
          params: { client_assertion_type: 'urn:example:saml', client_assertion: assertion },
          authorizationHeader: '',
        }),
      ).toThrowError(expect.objectContaining({ error: TokenErrorCode.InvalidClient, errorDescription: 'Unsupported client_assertion_type' }));
    });
  });

  describe('validateClientAuthMethod', () => {
    it('should accept private_key_jwt without a client_secret for a client that registered it', () => {
      expect(validateClientAuthMethod(pkjwtClient, { method: 'private_key_jwt' })).toBeUndefined();
    });

    // Downgrade protection (OIDC Core 1.0 §9).
    it('should reject private_key_jwt for a client registered with client_secret_basic', () => {
      expect(() => validateClientAuthMethod(confidentialClient, { method: 'private_key_jwt' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    it('should reject client_secret_basic for a client registered with private_key_jwt only', () => {
      expect(() => validateClientAuthMethod(pkjwtClient, { method: 'client_secret_basic', clientSecret: 's' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    it('should reject private_key_jwt for a public client', () => {
      expect(() => validateClientAuthMethod(publicClient, { method: 'private_key_jwt' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });
  });
});

// RFC 8705 §2: tls_client_auth and self_signed_tls_client_auth. The caller matches the
// client certificate and hands the result over; core never sees the certificate.
describe('mutual TLS client authentication', () => {
  const selfSignedClient: TokenClientInfo = { clientId: 'mtls-client', tokenEndpointAuthMethods: ['self_signed_tls_client_auth'] };
  const pkiClient: TokenClientInfo = { clientId: 'pki-client', tokenEndpointAuthMethods: ['tls_client_auth'] };

  describe('isMutualTlsClientAuthMethod', () => {
    it.each(['tls_client_auth', 'self_signed_tls_client_auth'] as const)('should return true for %s', (method) => {
      expect(isMutualTlsClientAuthMethod(method)).toBe(true);
    });

    it.each(['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'] as const)(
      'should return false for %s',
      (method) => {
        expect(isMutualTlsClientAuthMethod(method)).toBe(false);
      },
    );
  });

  describe('selectMutualTlsClientAuthMethod', () => {
    it('should return the method of an authentication of the same client', () => {
      expect(
        selectMutualTlsClientAuthMethod('mtls-client', { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' }),
      ).toBe('self_signed_tls_client_auth');
    });

    it('should return undefined without an authentication', () => {
      expect(selectMutualTlsClientAuthMethod('mtls-client', undefined)).toBeUndefined();
    });

    it('should return undefined for an authentication of another client', () => {
      expect(
        selectMutualTlsClientAuthMethod('mtls-client', { clientId: 'other-client', method: 'self_signed_tls_client_auth' }),
      ).toBeUndefined();
    });
  });

  describe('extractClientCredentials', () => {
    it('should return the method of the certificate authentication for a request with a client_id only', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'mtls-client' },
          authorizationHeader: '',
          mutualTls: { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' },
        }),
      ).toEqual({ clientId: 'mtls-client', clientSecret: undefined, method: 'self_signed_tls_client_auth' });
    });

    it('should return tls_client_auth when the caller authenticated the client with it', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'pki-client' },
          authorizationHeader: '',
          mutualTls: { clientId: 'pki-client', method: 'tls_client_auth' },
        }).method,
      ).toBe('tls_client_auth');
    });

    it('should return none for a request with a client_id only and no certificate authentication', () => {
      expect(extractClientCredentials({ params: { client_id: 'mtls-client' }, authorizationHeader: '' }).method).toBe('none');
    });

    it('should return none when the certificate authentication is of another client', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'mtls-client' },
          authorizationHeader: '',
          mutualTls: { clientId: 'other-client', method: 'self_signed_tls_client_auth' },
        }).method,
      ).toBe('none');
    });

    // OAuth 2.1 §2.3: the credential the request sent names the method, not the certificate.
    it('should return client_secret_post for a request that also sends a client_secret', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'mtls-client', client_secret: 's' },
          authorizationHeader: '',
          mutualTls: { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' },
        }).method,
      ).toBe('client_secret_post');
    });

    it('should return client_secret_basic for a request that also sends a Basic header', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'mtls-client' },
          authorizationHeader: basicHeader('mtls-client', 's'),
          mutualTls: { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' },
        }).method,
      ).toBe('client_secret_basic');
    });

    // RFC 8705 §2: the client names itself with client_id.
    it('should reject a request without a client_id with invalid_client, certificate authentication or not', () => {
      expect(() =>
        extractClientCredentials({
          params: {},
          authorizationHeader: '',
          mutualTls: { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' },
        }),
      ).toThrowError(expect.objectContaining({ error: TokenErrorCode.InvalidClient }));
    });
  });

  describe('validateClientAuthMethod', () => {
    it('should accept self_signed_tls_client_auth without a client_secret for a client that registered it', () => {
      expect(validateClientAuthMethod(selfSignedClient, { method: 'self_signed_tls_client_auth' })).toBeUndefined();
    });

    it('should accept tls_client_auth without a client_secret for a client that registered it', () => {
      expect(validateClientAuthMethod(pkiClient, { method: 'tls_client_auth' })).toBeUndefined();
    });

    it('should reject self_signed_tls_client_auth for a client registered with tls_client_auth only', () => {
      expect(() => validateClientAuthMethod(pkiClient, { method: 'self_signed_tls_client_auth' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    it('should reject self_signed_tls_client_auth for a client registered with client_secret_basic', () => {
      expect(() => validateClientAuthMethod(confidentialClient, { method: 'self_signed_tls_client_auth' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    it('should reject self_signed_tls_client_auth for a public client', () => {
      expect(() => validateClientAuthMethod(publicClient, { method: 'self_signed_tls_client_auth' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    // A request of a certificate client that was not authenticated with its certificate presents nothing.
    it('should reject a request without a credential from a client registered with self_signed_tls_client_auth only', () => {
      expect(() => validateClientAuthMethod(selfSignedClient, { method: 'none' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });

    it('should reject a client_secret from a client registered with self_signed_tls_client_auth only', () => {
      expect(() =>
        validateClientAuthMethod(selfSignedClient, { method: 'client_secret_basic', clientSecret: 's' }),
      ).toThrowError(expect.objectContaining({ error: TokenErrorCode.InvalidClient }));
    });
  });

  describe('verifyClientSecret', () => {
    // The certificate is the credential: a caller must not fall back to the secret check.
    it('should reject a client registered with self_signed_tls_client_auth, which has no secret', async () => {
      const error = await captureAsyncError(() => verifyClientSecret(selfSignedClient, undefined));

      expect(error?.error).toBe(TokenErrorCode.InvalidClient);
    });
  });
});
