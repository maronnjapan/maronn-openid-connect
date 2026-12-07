import type {
  CustomClientMetadataValidator,
  VerifiedSoftwareStatement,
} from '@maronn-openid-connect/experimental/dynamic-client-registration';

/**
 * Decides whether a registration request may register, from the Bearer token
 * of its Authorization header (OIDC Dynamic Client Registration 1.0 §3; RFC
 * 6750 §2.1). true accepts the request; false answers 401 with
 * error="invalid_token" (RFC 6750 §3.1). A request without a Bearer token is
 * answered 401 with a bare challenge before this function runs.
 */
export type InitialAccessTokenVerifier = (
  token: string,
  config: DynamicClientRegistrationConfig,
) => Promise<boolean> | boolean;

/**
 * Verifies a software_statement (RFC 7591 §2.3) and returns the metadata it
 * asserts, which the register endpoint applies over the plain JSON values
 * (RFC 7591 §3.1.1). Throw ClientRegistrationError with
 * invalid_software_statement or unapproved_software_statement to reject it
 * (§3.2.2). RFC 7591 leaves the trust criteria to the server, so this function
 * alone decides them: which issuers it accepts, how it verifies the signature,
 * which claims it reads. Nothing in the generated code examines the statement.
 */
export type SoftwareStatementVerifier = (
  softwareStatement: string,
  config: DynamicClientRegistrationConfig,
) => Promise<VerifiedSoftwareStatement> | VerifiedSoftwareStatement;

/**
 * EXPERIMENTAL — Dynamic Client Registration settings (RFC 7591), read by the
 * steps of the registration endpoint (POST /register). Change the values of
 * dynamicClientRegistrationConfig below, or extend them per deployment
 * without editing this file, the verifier functions included: with the
 * dynamicClientRegistration option of createApp() / applyOidc() (app.ts),
 * which feature.ts lays over them (mergeDynamicClientRegistrationConfig()),
 * or with extendDynamicClientRegistrationConfig() where the app starts (in
 * Next.js, instrumentation.ts).
 *
 * - maxRegisteredClients: inventory cap on dynamic registrations
 *   (RFC 7591 §5 DoS consideration). The cap answers 429, not
 *   invalid_client_metadata: nothing about the metadata is wrong, so a
 *   metadata-retry loop must not be invited.
 * - maxRegistrationBodyBytes: request body limit in UTF-8 bytes.
 * - tokenEndpointAuthMethods: the token_endpoint_auth_method values a client may
 *   register (RFC 7591 §2): the four the authenticate-client steps verify
 *   (client-auth.ts) as generated. Add another method here once those steps
 *   verify it. A method outside client_secret_basic / client_secret_post /
 *   client_secret_jwt registers a confidential client without a client_secret;
 *   a private_key_jwt client registers jwks or jwks_uri, and its keys serve
 *   the private_key_jwt purpose of jwksPurposes (OIDC Core 1.0 §9).
 * - grantTypes: the grant_type values a client may register, among those this
 *   provider answers (authorization_code, the grants of the generated features,
 *   implicit while a feature answers a token or id_token response type). A
 *   grant the provider does not answer is never registrable, whatever is listed
 *   here. Add the URN of an experimental grant (token exchange, device code,
 *   CIBA) to let dynamically registered clients use it.
 * - jwksPurposes: the ClientKeyResolver purposes the jwks of a registration
 *   serves — a registered key verifies signed Request Objects (request_object),
 *   and stands ready for private_key_jwt and DPoP once a project adds them.
 * - acceptJwksUri: true as generated, which registers a jwks_uri (RFC 7591 §2)
 *   and returns it in the 201 response. The OP checks the URL at registration
 *   (https, no fragment or userinfo, no localhost or loopback, private or
 *   link-local address unless allowInsecureClientJwksUri of config.ts allows
 *   them) and fetches it only when it needs the keys (client-jwks-uri.ts), for
 *   the purposes of clientJwksUriPurposes. Set false to ignore jwks_uri as
 *   metadata this provider does not understand: an open registration endpoint
 *   then never leads the OP to fetch a URL a stranger registered. A
 *   registration with both jwks and jwks_uri is refused either way.
 * - verifyInitialAccessToken: undefined as generated, which leaves registration
 *   open (RFC 7591 §3.1 SHOULD). Set a function to require an initial access
 *   token (OIDC Dynamic Client Registration 1.0 §3): POST /register then answers
 *   401 to a request without a Bearer token, and the function decides whether
 *   the presented token may register. The generated code verifies no token of
 *   its own — the token format, its issuance and its lookup are the function's.
 * - verifySoftwareStatement: undefined as generated, which ignores a
 *   software_statement (RFC 7591 §3.1.1 lets a server that does not support
 *   them do so). Set a function to accept software statements: POST /register
 *   then requires one (invalid_client_metadata without it), and the function
 *   verifies it and returns the metadata it asserts. The generated code
 *   verifies no statement of its own.
 * - customClientMetadata: metadata beyond the standard fields that a
 *   registration may carry (RFC 7591 §2 lets a provider understand more). Each
 *   entry names one field and validates its value: return the value to register
 *   (it is echoed in the 201 response and kept in
 *   RegisteredClient.registrationMetadata), return undefined to leave the field
 *   out, or throw ClientRegistrationError with invalid_client_metadata to reject
 *   the registration. The validator also runs when the field is absent, so it
 *   can return a default. Empty as generated: every field outside the standard
 *   ones is ignored (RFC 7591 §2 MUST). Example — a tenant identifier of at
 *   most 64 characters:
 *
 *     tenant_id: (value) => {
 *       if (value === undefined) return undefined;
 *       if (typeof value !== 'string' || !/^[a-z0-9-]{1,64}$/.test(value)) {
 *         throw new ClientRegistrationError('invalid_client_metadata', 'tenant_id must be a lowercase identifier');
 *       }
 *       return value;
 *     },
 */
export interface DynamicClientRegistrationConfig {
  maxRegisteredClients: number;
  maxRegistrationBodyBytes: number;
  tokenEndpointAuthMethods: readonly string[];
  grantTypes: readonly string[];
  jwksPurposes: readonly string[];
  acceptJwksUri: boolean;
  verifyInitialAccessToken: InitialAccessTokenVerifier | undefined;
  verifySoftwareStatement: SoftwareStatementVerifier | undefined;
  customClientMetadata: Readonly<Record<string, CustomClientMetadataValidator>>;
}

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & {
  __oidcDynamicClientRegistrationConfig?: DynamicClientRegistrationConfig;
};

export const dynamicClientRegistrationConfig: DynamicClientRegistrationConfig =
  (configRegistry.__oidcDynamicClientRegistrationConfig ??= {
    maxRegisteredClients: 100,
    maxRegistrationBodyBytes: 16384,
    tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'],
    grantTypes: ['authorization_code', 'refresh_token', 'implicit'],
    jwksPurposes: ['request_object', 'private_key_jwt', 'dpop'],
    acceptJwksUri: true,
    verifyInitialAccessToken: undefined,
    verifySoftwareStatement: undefined,
    customClientMetadata: {},
  });

/**
 * `base` に `additions` を重ねた新しい設定を返す。
 *
 * `base` は書き換えない。
 * `app.ts` の `createApp()` / `applyOidc()` の `dynamicClientRegistration` オプションは、`feature.ts` がこの関数で `dynamicClientRegistrationConfig` に重ねる。
 *
 * 一覧と表は置き換えずに追加するので、デプロイごとの設定は、生成されたコードが許す値を繰り返し書かずに広げられる。
 * `tokenEndpointAuthMethods`、`grantTypes`、`jwksPurposes` には指定した値を重複なく加え、`customClientMetadata` には指定した検証関数を加える（生成された検証関数と同じ名前なら、生成されたほうを置き換える）。
 * それ以外の項目（数値の設定と検証関数）は指定した値で置き換え、省いた項目と `undefined` の項目は `base` の値のまま残す。
 * 生成された一覧から値を除くときや、上で設定した検証関数を外すときは、このファイルの `dynamicClientRegistrationConfig` を直接編集する。
 */
export function mergeDynamicClientRegistrationConfig(
  base: DynamicClientRegistrationConfig,
  additions: Partial<DynamicClientRegistrationConfig> = {},
): DynamicClientRegistrationConfig {
  const { tokenEndpointAuthMethods, grantTypes, jwksPurposes, customClientMetadata: customMetadata, ...replaced } = additions;
  const config: DynamicClientRegistrationConfig = { ...base };
  for (const [name, value] of Object.entries(replaced)) {
    if (value !== undefined) (config as unknown as Record<string, unknown>)[name] = value;
  }
  config.tokenEndpointAuthMethods = [...new Set([...base.tokenEndpointAuthMethods, ...(tokenEndpointAuthMethods ?? [])])];
  config.grantTypes = [...new Set([...base.grantTypes, ...(grantTypes ?? [])])];
  config.jwksPurposes = [...new Set([...base.jwksPurposes, ...(jwksPurposes ?? [])])];
  config.customClientMetadata = { ...base.customClientMetadata, ...customMetadata };
  return config;
}

/**
 * このプロセスの設定に `additions` を重ねる。
 *
 * アプリが起動するところ（Next.js では `instrumentation.ts`）で呼ぶ。
 * `dynamicClientRegistrationConfig` のオブジェクトをその場で書き換え、何も返さない。
 * このオブジェクトは `globalThis` に置いたプロセスで 1 つのものなので、書き換えた値はどのリクエストの処理にも届く。
 * 追加と置き換えの規則は `mergeDynamicClientRegistrationConfig()` と同じである。
 */
export function extendDynamicClientRegistrationConfig(additions: Partial<DynamicClientRegistrationConfig>): void {
  Object.assign(
    dynamicClientRegistrationConfig,
    mergeDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, additions),
  );
}

declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXPERIMENTAL (RFC 7591): every metadata value a dynamic registration
     * registered, in the wire form of the registration response (defaults
     * applied, custom metadata included), so a project's own code can read
     * client_name, logo_uri or a custom field of the client. Absent for the
     * clients of db/.
     */
    registrationMetadata?: Readonly<Record<string, unknown>>;
  }
}
