import { applySoftwareStatement } from '../../../software-statement.js';
import { ClientRegistrationError } from '../../../registration-error.js';
import { type ParsedClientRegistration } from '../../../registration-request.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'verify-software-statement',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'validate',
  label: 'ソフトウェアステートメントを検証して適用する',
  spec: 'RFC 7591 §2.3 / §3.1.1',
  function: 'resolveRegistrationMetadata',
  consumes: ['registration'],
  produces: ['metadata'],
  removable: false,
});

export async function resolveRegistrationMetadata(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  registration: ParsedClientRegistration,
): Promise<Record<string, unknown>> {
  const config = deps.dynamicClientRegistrationConfig;
  if (config.verifySoftwareStatement === undefined) {
    return registration.metadata;
  }
  if (registration.softwareStatement === undefined) {
    throw new ClientRegistrationError('invalid_client_metadata', 'software_statement is required');
  }
  const verified = await config.verifySoftwareStatement(registration.softwareStatement, config);
  return applySoftwareStatement(registration.metadata, registration.softwareStatement, verified);
}
