import { withContent, type GeneratedFile } from './generated-file.js';
import type { OidcFeatureConfig } from './registry.js';

/** CLI で既存の機能を組み合わせる。実行時の機能一覧にプロファイルを追加しない。 */
export function selectFapi2Features(enable: string[], disable: string[]): void {
  const required = ['pkce', 'par', 'mtls', 'dpop', 'jwt-introspection-response', 'introspection', 'oauth-authorization-server-metadata'];
  const optional = ['request-object', 'jarm', 'client-credentials', 'refresh-token', 'revocation'];
  const incompatible = enable.find(id => !required.includes(id) && !optional.includes(id));
  if (incompatible) throw new Error('--fapi2 cannot enable ' + incompatible);
  for (const name of required) if (!enable.includes(name)) enable.push(name);
  disable.push('implicit-flow', 'hybrid-flow', 'form-post-response-mode');
  if (!enable.includes('request-object')) disable.push('request-object');
}

/** 生成元が変わった場合、設定の一部だけを適用した OP を出力しない。 */
function configure(files: GeneratedFile[], path: string, original: string, replacement: string): void {
  const index = files.findIndex(f => f.path === path || f.path === '_oidc-provider/' + path);
  const file = files[index];
  if (!file || file.content.split(original).length !== 2) throw new Error('Cannot configure ' + path + ' for --fapi2');
  files[index] = withContent(file, 'cli:presets.ts#configureFapi2', file.content.replace(original, replacement));
}

/** 生成した各仕様の設定に値を入れる。認証、検証、発行は通常と同じ処理を通る。 */
export function configureFapi2(files: GeneratedFile[], features: OidcFeatureConfig): void {
  const settings = [
    "accessTokenFormat: 'opaque'",
    'authorizationCodeTtl: 60',
    'allowNonPkceAuthorizationCodeFlow: false',
    'requireConfidentialClients: true',
    "allowedClientAuthMethods: ['tls_client_auth', 'private_key_jwt']",
    'requireIssuerAsClientAssertionAudience: true',
    'requireSenderConstrainedAccessTokens: true',
    "requiredResponseSigningAlg: 'ES256'",
    "tokenEndpointAuthSigningAlgValuesSupported: ['ES256', 'PS256']",
    "introspectionSigningAlg: 'ES256'",
    "dpopSigningAlgValuesSupported: ['ES256', 'PS256', 'EdDSA']",
    'dpopProofLeewaySeconds: 10',
  ];
  if (features.refreshToken) settings.push('refreshTokenRotationEnabled: false');
  if (features.requestObject) settings.push(
    'allowUnsignedRequestObject: false', 'requestUriParameterSupported: false',
    "requestObjectSigningAlgValuesSupported: ['ES256', 'PS256']",
  );
  configure(files, 'config.ts', '    ...overrides,', ['    ...overrides,', ...settings.map(s => '    ' + s + ',')].join('\n'));
  const par = 'features/par/config.ts';
  configure(files, par, 'requirePushedAuthorizationRequests: false', 'requirePushedAuthorizationRequests: true');
  configure(files, par, 'allowPendingRequestReuse: false', 'allowPendingRequestReuse: true');
  configure(files, par, 'redirectErrorsToRegisteredUri: false', 'redirectErrorsToRegisteredUri: true');
  configure(files, par, 'requireHttpsRedirectUri: false', 'requireHttpsRedirectUri: true');
  configure(files, par, 'responseModes: undefined', features.jarm ? "responseModes: ['jwt', 'query.jwt']" : "responseModes: ['query']");
  if (features.requestObject) configure(files, par, 'signedRequestAlgorithms: undefined', "signedRequestAlgorithms: ['ES256', 'PS256']");
  if (features.jarm) configure(files, 'features/jarm/config.ts', "signingAlg: 'RS256'", "signingAlg: 'ES256'");
}
