// Local OIDF conformance suite only. Private keys go into the suite's ignored configuration.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../.generated/', import.meta.url)));
process.umask(0o077);
mkdirSync('fapi2', { recursive: true });
const [mode = 'sp', auth = 'mtls', sender = 'mtls', openid = mode === 'cc' ? 'plain_oauth' : 'openid_connect'] = process.argv.slice(2);
if (!['sp', 'cc', 'jar', 'jarm', 'both'].includes(mode) || !['mtls', 'private_key_jwt'].includes(auth)
    || !['mtls', 'dpop'].includes(sender) || !['openid_connect', 'plain_oauth'].includes(openid)
    || (mode === 'cc' && openid !== 'plain_oauth')) throw new Error('Unsupported FAPI variant');
const issuer = 'https://op-tls:3443';
const suite = 'https://conformance-nginx:8443';
const alias = ['maronn', mode, auth, sender, openid].join('-').replaceAll('_', '-');
const callback = suite + '/test/a/' + alias + '/callback';
const jar = mode === 'jar' || mode === 'both';
const jarm = mode === 'jarm' || mode === 'both';
const scope = openid === 'openid_connect' ? 'openid accounts' : 'accounts';
const planName = jar || jarm ? 'fapi2-message-signing-final-test-plan' : 'fapi2-security-profile-final-test-plan';
const variant = {
  client_auth_type: auth, sender_constrain: sender, authorization_request_type: 'simple', openid,
  grant_management: 'disabled', fapi_profile: mode === 'cc' ? 'fapi_client_credentials_grant' : 'plain_fapi',
};
if (jar || jarm) {
  variant.fapi_request_method = jar ? 'signed_non_repudiation' : 'unsigned';
  variant.fapi_response_mode = jarm ? 'jarm' : 'plain_response';
}
const plan = planName + Object.entries(variant).map(([name, value]) => '[' + name + '=' + value + ']').join('');
writeFileSync('fapi2-query.txt', new URLSearchParams({ planName, variant: JSON.stringify(variant) }).toString());
const resource = issuer + '/accounts';
const config = {
  alias, description: 'Local maronn FAPI 2.0 test',
  server: { discoveryUrl: issuer + '/.well-known/' + (openid === 'openid_connect' ? 'openid-configuration' : 'oauth-authorization-server') },
  resource: { resourceUrl: resource },
  browser: [{
    match: issuer + '/authorize*',
    tasks: [
      { task: 'Login', match: issuer + '/login*', optional: true, commands: [
        ['text', 'name', 'username', 'testuser', 'optional'], ['text', 'name', 'password', 'password', 'optional'],
        ['click', 'css', 'button[type="submit"]'],
      ] },
      { task: 'Consent', match: issuer + '/consent*', optional: true, commands: [['click', 'css', 'button[value="approve"]']] },
      { task: 'Callback', match: suite + '/test/*/callback*', optional: true, commands: [['wait', 'id', 'submission_complete', 10]] },
    ],
  }],
};
const clients = [];
for (const suffix of ['', '2']) {
  const id = 'client' + suffix;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const attributes = { alg: 'PS256', use: 'sig', kid: id };
  const keys = [{ ...publicKey.export({ format: 'jwk' }), ...attributes }];
  const method = auth === 'mtls' ? 'tls_client_auth' : auth;
  clients.push({
    clientId: id, clientType: 'confidential', redirectUris: suffix ? [callback, callback + '?dummy1=lorem&dummy2=ipsum'] : [callback],
    tokenEndpointAuthMethods: [method],
    tlsClientAuthSanDns: auth === 'mtls' ? id + '.example.org' : undefined,
    tlsClientCertificateBoundAccessTokens: sender === 'mtls', dpopBoundAccessTokens: sender === 'dpop',
    tokenEndpointAuthSigningAlg: auth === 'private_key_jwt' ? 'PS256' : undefined,
    idTokenSignedResponseAlg: 'ES256', requestObjectSigningAlg: jar ? 'PS256' : undefined,
    keys: { private_key_jwt: auth === 'private_key_jwt' ? { keys } : undefined, request_object: jar ? { keys } : undefined },
    grantTypes: mode === 'cc' ? ['client_credentials'] : ['authorization_code', 'refresh_token'],
    scope: scope.split(' '), responseTypes: ['code'],
  });
  config[id] = {
    client_id: id, scope, redirect_uri: callback, token_endpoint_auth_method: method,
    jwks: { keys: [{ ...privateKey.export({ format: 'jwk' }), ...attributes }] },
    dpop_signing_alg: 'ES256',
  };
  if (auth === 'mtls' || sender === 'mtls') {
    const file = 'certs/' + id;
    execFileSync('openssl', ['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', file + '.key',
      '-out', file + '.csr', '-subj', '/CN=' + id], { stdio: 'ignore' });
    writeFileSync(file + '.ext', 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\nsubjectAltName=DNS:' + id + '.example.org\n');
    execFileSync('openssl', ['x509', '-req', '-in', file + '.csr', '-CA', 'certs/ca.crt', '-CAkey', 'certs/ca.key',
      '-CAcreateserial', '-days', '2', '-extfile', file + '.ext', '-out', file + '.crt'], { stdio: 'ignore' });
    config['mtls' + suffix] = {
      cert: readFileSync(file + '.crt', 'utf8'), key: readFileSync(file + '.key', 'utf8'), ca: readFileSync('certs/ca.crt', 'utf8'),
    };
  }
}
writeFileSync('fapi2/op.json', JSON.stringify({ issuer, clients }));
writeFileSync('fapi2-config.json', JSON.stringify(config, null, 2));
// These two modules require different user actions. Keep the registered clients identical.
const deny = structuredClone(config);
deny.browser[0].tasks[0].commands[0][3] = 'otheruser';
deny.browser[0].tasks[1].commands = [['click', 'css', 'button[value="deny"]']];
writeFileSync('fapi2-deny.json', JSON.stringify(deny));
config.browser.unshift({ match: issuer + '/authorize*', 'match-limit': 1, tasks: [] });
writeFileSync('fapi2-revisit.json', JSON.stringify(config));
writeFileSync('fapi2-plan.txt', plan);
console.log(plan);
// This module tests bypassing an mTLS alias. The suite skips it when no TLS client cert is used.
const nonAlias = 'fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint';
const selected = process.env.FAPI_MODULES?.split(',');
const skips = auth === 'private_key_jwt' && sender === 'dpop' && (!selected || selected.includes(nonAlias))
  ? [{ 'test-name': nonAlias, variant: { client_auth_type: auth, sender_constrain: sender }, 'configuration-filename': '*fapi2-config.json' }]
  : [];
writeFileSync('fapi2-skips.json', JSON.stringify(skips));
