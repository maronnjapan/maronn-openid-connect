import {
  parseClientRegistrationBody,
  type ParsedClientRegistration,
} from '../../../registration-request.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'parse',
  label: 'JSON のメタデータを読み取る',
  spec: 'RFC 7591 §3.1',
  function: 'parseRegistrationRequest',
  consumes: ['request'],
  produces: ['registration'],
  removable: false,
});

export function parseRegistrationRequest(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  body: string | null,
): ParsedClientRegistration {
  if (body === null) throw new Error('The body of the registration request could not be read');
  const config = deps.dynamicClientRegistrationConfig;
  return parseClientRegistrationBody(body, { maxBodyBytes: config.maxRegistrationBodyBytes });
}
