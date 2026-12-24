import { applySoftwareStatement } from '../../../software-statement';
import { ClientRegistrationError } from '../../../registration-error';
import { type ParsedClientRegistration } from '../../../registration-request';
import { step } from '../../../../../endpoints/step';
import type { ProviderDependencies } from '../../../../../dependencies';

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
