import { beforeAll, describe, expect, it } from 'vitest';
import { WagDraft02Error } from './errors.js';
import {
  WAG_DRAFT_02_CLOCK_SKEW_SEC,
  WAG_DRAFT_02_GRANT_PROFILE,
  WAG_DRAFT_02_GRANT_TYPE,
  WAG_DRAFT_02_JWT_TYP,
  WAG_DRAFT_02_TOKEN_TYPE,
  decodeWagDraft02Assertion,
  matchWagDraft02Registration,
  omitWagDraft02Nickname,
  parseWagDraft02Params,
  resolveWagDraft02ExpiresIn,
  resolveWagDraft02Resource,
  resolveWagDraft02Scope,
  validateWagDraft02Claims,
  validateWagDraft02Registrations,
  verifyWagDraft02Signature,
  wagDraft02AgentSubject,
  type WagDraft02Registration,
} from './redeem-wag-draft-02.js';
import { base64UrlFromJson, generateTestEs256Key, signTestJwt, type TestEs256Key } from './test-helpers.js';

/** この認可サーバーの issuer。アサーションの期待する aud。 */
const ISSUER = 'https://as.saas.example';
/** Workload Identity Provider の issuer。アサーションの iss。 */
const WIDP_ISSUER = 'https://acme.agents.platform.example';

/** 2026-01-01T00:00:00Z。Unix epoch 秒で 1767225600。 */
const NOW = new Date('2026-01-01T00:00:00Z');
const NOW_SECONDS = 1767225600;

let widpKey: TestEs256Key;
let otherKey: TestEs256Key;

beforeAll(async () => {
  widpKey = await generateTestEs256Key('key-2026-10');
  otherKey = await generateTestEs256Key('other-key');
});

/** draft-02 §5.1 の例と同じ形のクレーム。 */
function wagClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: WIDP_ISSUER,
    sub: 'agent/7f3d9as3',
    nickname: 'Database Migration helper',
    roles: ['databases-team'],
    aud: ISSUER,
    exp: NOW_SECONDS + 300,
    iat: NOW_SECONDS,
    jti: '7d0f5a2b-93c8-4f0e-9c33-1b6a0e6d5f10',
    scope: 'tickets:read comments:write',
    ...overrides,
  };
}

function wagHeader(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { typ: WAG_DRAFT_02_JWT_TYP, alg: 'ES256', kid: 'key-2026-10', ...overrides };
}

async function signWag(options: {
  header?: Record<string, unknown>;
  claims?: Record<string, unknown>;
  key?: TestEs256Key;
} = {}): Promise<string> {
  return signTestJwt({
    header: options.header ?? wagHeader(),
    payload: options.claims ?? wagClaims(),
    privateKey: (options.key ?? widpKey).privateKey,
  });
}

/** 例外を投げた関数のエラーを返す。投げなければ undefined。 */
function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** 拒否された Promise のエラーを返す。拒否されなければ undefined。 */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return undefined;
}

function registration(overrides: Partial<WagDraft02Registration> = {}): WagDraft02Registration {
  return { id: 'acme', issuer: WIDP_ISSUER, ...overrides };
}

describe('wag-draft-02 constants', () => {
  it('should expose the identifiers draft-02 defines', () => {
    expect({
      grantType: WAG_DRAFT_02_GRANT_TYPE,
      typ: WAG_DRAFT_02_JWT_TYP,
      profile: WAG_DRAFT_02_GRANT_PROFILE,
      tokenType: WAG_DRAFT_02_TOKEN_TYPE,
      clockSkew: WAG_DRAFT_02_CLOCK_SKEW_SEC,
    }).toEqual({
      grantType: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      typ: 'oauth-wag+jwt',
      profile: 'urn:ietf:params:oauth:grant-profile:wag',
      tokenType: 'urn:ietf:params:oauth:token-type:wag',
      clockSkew: 60,
    });
  });
});

describe('WagDraft02Error', () => {
  it('should start the description of an administrator error with who must act', () => {
    const error = new WagDraft02Error('invalid_grant', 'administrator', 'no registration');
    expect(error.errorDescription).toBe(
      'An administrator of the authorization server must act: no registration',
    );
  });

  it('should start the description of a platform error with who must act', () => {
    const error = new WagDraft02Error('invalid_grant', 'platform', 'the assertion has expired');
    expect(error.errorDescription).toBe('The platform must act: the assertion has expired');
  });

  it('should always answer with 400', () => {
    expect(new WagDraft02Error('invalid_target', 'platform', 'x').statusCode).toBe(400);
  });
});

describe('parseWagDraft02Params', () => {
  it('should return the assertion, scope and resource', () => {
    expect(
      parseWagDraft02Params({
        grant_type: WAG_DRAFT_02_GRANT_TYPE,
        assertion: ' a.b.c ',
        scope: 'tickets:read',
        resource: 'https://tickets.saas.example',
        client_id: 'ignored',
      }),
    ).toEqual({ assertion: 'a.b.c', scope: 'tickets:read', resource: 'https://tickets.saas.example' });
  });

  it('should leave out a scope and a resource that were not sent', () => {
    expect(parseWagDraft02Params({ assertion: 'a.b.c', scope: ' ' })).toEqual({ assertion: 'a.b.c' });
  });

  it('should reject a missing assertion with invalid_request for the platform', () => {
    const error = thrownBy(() => parseWagDraft02Params({ grant_type: WAG_DRAFT_02_GRANT_TYPE }));
    expect(error).toMatchObject({ name: 'WagDraft02Error', code: 'invalid_request', actor: 'platform' });
  });
});

describe('decodeWagDraft02Assertion', () => {
  it('should return the header, the claims and the signing input of a WAG', async () => {
    const assertion = await signWag();
    const [header, claims, signature] = assertion.split('.');
    expect(decodeWagDraft02Assertion(assertion)).toEqual({
      header: wagHeader(),
      claims: wagClaims(),
      signingInput: `${header}.${claims}`,
      signature,
    });
  });

  it('should accept a typ that differs in case or carries the application/ prefix', async () => {
    const upper = await signWag({ header: wagHeader({ typ: 'OAuth-WAG+JWT' }) });
    const prefixed = await signWag({ header: wagHeader({ typ: 'application/oauth-wag+jwt' }) });
    expect([decodeWagDraft02Assertion(upper).header['typ'], decodeWagDraft02Assertion(prefixed).header['typ']]).toEqual([
      'OAuth-WAG+JWT',
      'application/oauth-wag+jwt',
    ]);
  });

  it('should reject a typ other than oauth-wag+jwt with invalid_grant for the platform', async () => {
    const assertion = await signWag({ header: wagHeader({ typ: 'oauth-id-jag+jwt' }) });
    expect(thrownBy(() => decodeWagDraft02Assertion(assertion))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
      errorDescription: 'The platform must act: the assertion typ must be oauth-wag+jwt',
    });
  });

  it('should reject a missing typ', async () => {
    const assertion = await signWag({ header: { alg: 'ES256' } });
    expect(thrownBy(() => decodeWagDraft02Assertion(assertion))).toMatchObject({ code: 'invalid_grant' });
  });

  it('should reject a value that is not a compact JWS', () => {
    expect(thrownBy(() => decodeWagDraft02Assertion('not-a-jwt'))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
    });
  });

  it('should reject segments that are not base64url JSON objects', () => {
    const assertion = `${base64UrlFromJson(['array'])}.${base64UrlFromJson(wagClaims())}.sig`;
    expect(thrownBy(() => decodeWagDraft02Assertion(assertion))).toMatchObject({ code: 'invalid_grant' });
  });
});

describe('validateWagDraft02Registrations', () => {
  it('should accept registrations with dedicated issuers', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration(),
        registration({ id: 'other', issuer: 'https://other.platform.example' }),
      ]),
    ).not.toThrow();
  });

  it('should accept registrations that share an issuer and name the same claim with different values', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration({ id: 'acme', tenant: { claim: 'tenant', value: 'acme' } }),
        registration({ id: 'globex', tenant: { claim: 'tenant', value: 'globex' } }),
      ]),
    ).not.toThrow();
  });

  it('should reject registrations that share an issuer when one names no claim', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration({ id: 'acme', tenant: { claim: 'tenant', value: 'acme' } }),
        registration({ id: 'everyone' }),
      ]),
    ).toThrow(/share the issuer/);
  });

  it('should reject registrations that share an issuer and name different claims', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration({ id: 'acme', tenant: { claim: 'tenant', value: 'acme' } }),
        registration({ id: 'globex', tenant: { claim: 'org', value: 'globex' } }),
      ]),
    ).toThrow(/share the issuer/);
  });

  it('should reject registrations that share an issuer and name the same value', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration({ id: 'acme', tenant: { claim: 'tenant', value: 'acme' } }),
        registration({ id: 'acme-2', tenant: { claim: 'tenant', value: 'acme' } }),
      ]),
    ).toThrow(/share the issuer/);
  });

  it('should reject an id used more than once', () => {
    expect(() =>
      validateWagDraft02Registrations([
        registration(),
        registration({ issuer: 'https://other.platform.example' }),
      ]),
    ).toThrow(/more than once/);
  });

  it('should reject an id that holds a colon', () => {
    expect(() => validateWagDraft02Registrations([registration({ id: 'acme:prod' })])).toThrow(/must consist of/);
  });

  it('should reject an issuer that is not https', () => {
    expect(() =>
      validateWagDraft02Registrations([registration({ issuer: 'http://acme.agents.platform.example' })]),
    ).toThrow(/https URL/);
  });

  it('should reject an issuer with a query or a fragment', () => {
    const withQuery = thrownBy(() =>
      validateWagDraft02Registrations([registration({ issuer: `${WIDP_ISSUER}?tenant=acme` })]),
    );
    const withFragment = thrownBy(() =>
      validateWagDraft02Registrations([registration({ issuer: `${WIDP_ISSUER}#acme` })]),
    );
    expect([withQuery, withFragment].map((error) => error instanceof Error)).toEqual([true, true]);
  });

  it('should accept an http issuer only when insecure issuers are allowed', () => {
    expect(() =>
      validateWagDraft02Registrations([registration({ issuer: 'http://localhost:4000' })], {
        allowInsecureIssuers: true,
      }),
    ).not.toThrow();
  });

  it('should reject a tenant without a claim name or a value', () => {
    expect(() =>
      validateWagDraft02Registrations([registration({ tenant: { claim: 'tenant', value: '' } })]),
    ).toThrow(/tenant needs/);
  });
});

describe('matchWagDraft02Registration', () => {
  it('should return the registration whose issuer equals the iss claim', () => {
    const registrations = [registration({ id: 'other', issuer: 'https://other.platform.example' }), registration()];
    expect(matchWagDraft02Registration(registrations, wagClaims()).id).toBe('acme');
  });

  it('should compare the issuer as a string, without normalizing it', () => {
    const error = thrownBy(() => matchWagDraft02Registration([registration()], wagClaims({ iss: `${WIDP_ISSUER}/` })));
    expect(error).toMatchObject({ code: 'invalid_grant', actor: 'administrator' });
  });

  it('should pick the registration by the tenant claim when registrations share an issuer', () => {
    const registrations = [
      registration({ id: 'acme', tenant: { claim: 'tenant', value: 'acme' } }),
      registration({ id: 'globex', tenant: { claim: 'tenant', value: 'globex' } }),
    ];
    expect(matchWagDraft02Registration(registrations, wagClaims({ tenant: 'globex' })).id).toBe('globex');
  });

  it('should not match an assertion that lacks the named claim', () => {
    const registrations = [registration({ tenant: { claim: 'tenant', value: 'acme' } })];
    expect(thrownBy(() => matchWagDraft02Registration(registrations, wagClaims()))).toMatchObject({
      code: 'invalid_grant',
      actor: 'administrator',
    });
  });

  it('should not match an assertion that carries another value in the named claim', () => {
    const registrations = [registration({ tenant: { claim: 'tenant', value: 'acme' } })];
    expect(thrownBy(() => matchWagDraft02Registration(registrations, wagClaims({ tenant: 'globex' })))).toMatchObject({
      code: 'invalid_grant',
      actor: 'administrator',
    });
  });

  it('should reject an assertion that matches no registration with invalid_grant for the administrator', () => {
    expect(thrownBy(() => matchWagDraft02Registration([], wagClaims()))).toMatchObject({
      code: 'invalid_grant',
      actor: 'administrator',
      errorDescription:
        'An administrator of the authorization server must act: no Workload Identity Provider registration matches the assertion',
    });
  });

  it('should reject an assertion without iss with invalid_grant for the platform', () => {
    const { iss: _iss, ...claims } = wagClaims();
    expect(thrownBy(() => matchWagDraft02Registration([registration()], claims))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
    });
  });

  it('should refuse to choose when an assertion matches more than one registration', () => {
    const registrations = [registration(), registration({ id: 'duplicate' })];
    const error = thrownBy(() => matchWagDraft02Registration(registrations, wagClaims()));
    expect([error instanceof Error, error instanceof WagDraft02Error]).toEqual([true, false]);
  });
});

describe('verifyWagDraft02Signature', () => {
  it('should accept a signature made with a key registered for the issuer', async () => {
    const assertion = decodeWagDraft02Assertion(await signWag());
    await expect(verifyWagDraft02Signature({ assertion, jwks: widpKey.jwks })).resolves.toBeUndefined();
  });

  it('should try every registered key when the header has no kid', async () => {
    const assertion = decodeWagDraft02Assertion(await signWag({ header: { typ: WAG_DRAFT_02_JWT_TYP, alg: 'ES256' } }));
    await expect(
      verifyWagDraft02Signature({ assertion, jwks: { keys: [otherKey.jwk, widpKey.jwk] } }),
    ).resolves.toBeUndefined();
  });

  it('should reject a signature made with a key that is not registered for the issuer', async () => {
    const assertion = decodeWagDraft02Assertion(await signWag({ key: otherKey }));
    expect(await rejectionOf(verifyWagDraft02Signature({ assertion, jwks: widpKey.jwks }))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
    });
  });

  it('should reject a kid that names no registered key', async () => {
    const assertion = decodeWagDraft02Assertion(await signWag({ header: wagHeader({ kid: 'unknown' }) }));
    expect(await rejectionOf(verifyWagDraft02Signature({ assertion, jwks: widpKey.jwks }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject claims changed after signing', async () => {
    const [header, , signature] = (await signWag()).split('.');
    const forged = `${header}.${base64UrlFromJson(wagClaims({ sub: 'agent/other' }))}.${signature}`;
    const assertion = decodeWagDraft02Assertion(forged);
    expect(await rejectionOf(verifyWagDraft02Signature({ assertion, jwks: widpKey.jwks }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject alg none', async () => {
    const assertion = decodeWagDraft02Assertion(
      `${base64UrlFromJson({ typ: WAG_DRAFT_02_JWT_TYP, alg: 'none' })}.${base64UrlFromJson(wagClaims())}.`,
    );
    expect(await rejectionOf(verifyWagDraft02Signature({ assertion, jwks: widpKey.jwks }))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
    });
  });

  it('should reject key material and key locations carried in the assertion', async () => {
    const errors = [];
    for (const header of [
      { jwk: otherKey.jwk },
      { jku: 'https://attacker.example/jwks.json' },
      { x5c: ['MIIB'] },
      { x5u: 'https://attacker.example/cert.pem' },
    ]) {
      const assertion = decodeWagDraft02Assertion(await signWag({ header: wagHeader(header), key: otherKey }));
      errors.push(await rejectionOf(verifyWagDraft02Signature({ assertion, jwks: otherKey.jwks })));
    }
    expect(errors.map((error) => (error as WagDraft02Error).code)).toEqual([
      'invalid_grant',
      'invalid_grant',
      'invalid_grant',
      'invalid_grant',
    ]);
  });
});

describe('validateWagDraft02Claims', () => {
  const audiences = [ISSUER, `${ISSUER}/token`];

  it('should return the claims of a valid assertion, further claims included', () => {
    expect(validateWagDraft02Claims({ claims: wagClaims(), audiences, now: NOW })).toEqual(wagClaims());
  });

  it('should accept the token endpoint URL as the audience when it is listed', () => {
    const claims = wagClaims({ aud: `${ISSUER}/token` });
    expect(validateWagDraft02Claims({ claims, audiences, now: NOW }).aud).toBe(`${ISSUER}/token`);
  });

  it('should accept an aud that is a single-element array', () => {
    const claims = wagClaims({ aud: [ISSUER] });
    expect(validateWagDraft02Claims({ claims, audiences, now: NOW }).aud).toEqual([ISSUER]);
  });

  it('should reject an aud with more than one value', () => {
    const claims = wagClaims({ aud: [ISSUER, 'https://other.example'] });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      code: 'invalid_grant',
      actor: 'platform',
    });
  });

  it('should reject an aud that names another authorization server', () => {
    const claims = wagClaims({ aud: 'https://other.example' });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject the token endpoint URL when only the issuer identifier is listed', () => {
    const claims = wagClaims({ aud: `${ISSUER}/token` });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences: [ISSUER], now: NOW }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject an assertion that lacks a required claim', () => {
    const codes = ['iss', 'sub', 'aud', 'exp', 'iat', 'jti'].map((claim) => {
      const { [claim]: _removed, ...claims } = wagClaims();
      return (thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW })) as WagDraft02Error | undefined)
        ?.code;
    });
    expect(codes).toEqual(Array.from({ length: 6 }, () => 'invalid_grant'));
  });

  it('should reject an expired assertion', () => {
    const claims = wagClaims({ exp: NOW_SECONDS - 61, iat: NOW_SECONDS - 361 });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      errorDescription: 'The platform must act: the assertion has expired',
    });
  });

  it('should accept an assertion that expired within the clock skew', () => {
    const claims = wagClaims({ exp: NOW_SECONDS - 60, iat: NOW_SECONDS - 360 });
    expect(validateWagDraft02Claims({ claims, audiences, now: NOW }).exp).toBe(NOW_SECONDS - 60);
  });

  it('should reject an iat in the future', () => {
    const claims = wagClaims({ iat: NOW_SECONDS + 61 });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject an nbf that has not come', () => {
    const claims = wagClaims({ nbf: NOW_SECONDS + 61 });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should reject a scope claim that is not a string', () => {
    const claims = wagClaims({ scope: ['tickets:read'] });
    expect(thrownBy(() => validateWagDraft02Claims({ claims, audiences, now: NOW }))).toMatchObject({
      code: 'invalid_grant',
    });
  });

  it('should accept any nickname without reading it', () => {
    const claims = wagClaims({ nickname: { not: 'a string' } });
    expect(validateWagDraft02Claims({ claims, audiences, now: NOW }).sub).toBe('agent/7f3d9as3');
  });
});

describe('omitWagDraft02Nickname', () => {
  it('should hand the policy every claim but the nickname', () => {
    const claims = validateWagDraft02Claims({ claims: wagClaims(), audiences: [ISSUER], now: NOW });
    const { nickname: _nickname, ...expected } = wagClaims();
    expect(omitWagDraft02Nickname(claims)).toEqual(expected);
  });
});

describe('resolveWagDraft02Resource', () => {
  const permitted = ['https://tickets.saas.example'];

  it('should return a requested resource the policy permits', () => {
    expect(resolveWagDraft02Resource({ requested: 'https://tickets.saas.example', permitted })).toBe(
      'https://tickets.saas.example',
    );
  });

  it('should reject a request without a resource with invalid_target for the platform', () => {
    expect(thrownBy(() => resolveWagDraft02Resource({ requested: undefined, permitted }))).toMatchObject({
      code: 'invalid_target',
      actor: 'platform',
    });
  });

  it('should reject a resource the policy does not permit with invalid_target for the administrator', () => {
    expect(
      thrownBy(() => resolveWagDraft02Resource({ requested: 'https://logs.saas.example', permitted })),
    ).toMatchObject({ code: 'invalid_target', actor: 'administrator' });
  });
});

describe('resolveWagDraft02Scope', () => {
  const permitted = ['tickets:read', 'comments:write'];

  it('should grant the asserted scopes when the request names none', () => {
    expect(
      resolveWagDraft02Scope({ requested: undefined, asserted: 'tickets:read comments:write', permitted }),
    ).toEqual(['tickets:read', 'comments:write']);
  });

  it('should narrow the asserted scopes to the requested ones', () => {
    expect(
      resolveWagDraft02Scope({ requested: 'tickets:read', asserted: 'tickets:read comments:write', permitted }),
    ).toEqual(['tickets:read']);
  });

  it('should reject a requested scope the assertion does not assert with invalid_scope for the platform', () => {
    expect(
      thrownBy(() => resolveWagDraft02Scope({ requested: 'comments:write', asserted: 'tickets:read', permitted })),
    ).toMatchObject({ code: 'invalid_scope', actor: 'platform' });
  });

  it('should reject a scope the policy does not permit with invalid_scope for the administrator', () => {
    expect(
      thrownBy(() =>
        resolveWagDraft02Scope({ requested: undefined, asserted: 'tickets:read tickets:delete', permitted }),
      ),
    ).toMatchObject({
      code: 'invalid_scope',
      actor: 'administrator',
      errorDescription:
        'An administrator of the authorization server must act: the agent holds no permission for the requested scope: tickets:delete',
    });
  });

  it('should return no scope when neither the assertion nor the request names one', () => {
    expect(resolveWagDraft02Scope({ requested: undefined, asserted: undefined, permitted })).toBeUndefined();
  });

  it('should reject a requested scope when the assertion asserts none', () => {
    expect(
      thrownBy(() => resolveWagDraft02Scope({ requested: 'tickets:read', asserted: undefined, permitted })),
    ).toMatchObject({ code: 'invalid_scope', actor: 'platform' });
  });
});

describe('resolveWagDraft02ExpiresIn', () => {
  it('should use the configured lifetime when the assertion stays acceptable for longer', () => {
    expect(
      resolveWagDraft02ExpiresIn({ accessTokenExpiresIn: 120, assertionExpiresAt: NOW_SECONDS + 300, now: NOW }),
    ).toBe(120);
  });

  it('should end the access token when the assertion stops being acceptable', () => {
    expect(
      resolveWagDraft02ExpiresIn({ accessTokenExpiresIn: 3600, assertionExpiresAt: NOW_SECONDS + 300, now: NOW }),
    ).toBe(360);
  });

  it('should never return less than one second', () => {
    expect(
      resolveWagDraft02ExpiresIn({ accessTokenExpiresIn: 3600, assertionExpiresAt: NOW_SECONDS - 60, now: NOW }),
    ).toBe(1);
  });
});

describe('wagDraft02AgentSubject', () => {
  it('should join the registration id and the sub with a colon', () => {
    expect(wagDraft02AgentSubject(registration(), 'agent/7f3d9as3')).toBe('acme:agent/7f3d9as3');
  });

  it('should tell apart the same sub of two registrations', () => {
    const other = registration({ id: 'globex', issuer: 'https://globex.platform.example' });
    expect(wagDraft02AgentSubject(registration(), 'agent-1')).not.toBe(wagDraft02AgentSubject(other, 'agent-1'));
  });
});
