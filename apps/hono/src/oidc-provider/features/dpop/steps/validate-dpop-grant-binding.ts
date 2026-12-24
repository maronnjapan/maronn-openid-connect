import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { step } from '../../../endpoints/step.js';
import { readDpopJkt, validateDpopBoundGrant } from '../binding.js';
import { tokenEndpointErrorOf } from '../error-responses.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-dpop-grant-binding',
  endpoint: 'token',
  feature: 'dpop',
  kind: 'validate',
  label: '認可コードとリフレッシュトークンを束縛した鍵を確かめる',
  spec: 'RFC 9449 §5 / §10',
  function: 'validateDpopGrantBinding',
  calls: ['authCodeStore.get', 'refreshTokenStore.get'],
  consumes: ['params', 'authenticatedClientId', 'dpopJkt'],
  produces: [],
  removable: false,
  after: ['verify-dpop-proof'],
  before: ['validate-grant-type'],
});

export async function validateDpopGrantBinding(
  deps: Pick<ProviderDependencies, 'authCodeStore' | 'refreshTokenStore'>,
  params: TokenRequestBody,
  authenticatedClientId: string,
  dpopJkt: string | undefined,
): Promise<void> {
  const record = await boundGrantRecordOf(deps, params);
  if (record === undefined || record.used || record.clientId !== authenticatedClientId) return;
  try {
    validateDpopBoundGrant(readDpopJkt(record), dpopJkt);
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}

async function boundGrantRecordOf(
  deps: Pick<ProviderDependencies, 'authCodeStore' | 'refreshTokenStore'>,
  params: TokenRequestBody,
): Promise<{ used: boolean; clientId: string } | undefined> {
  if (params.grant_type === 'authorization_code' && typeof params.code === 'string') {
    return (await deps.authCodeStore.get(params.code)) ?? undefined;
  }
  if (params.grant_type === 'refresh_token' && typeof params.refresh_token === 'string') {
    return (await deps.refreshTokenStore.get(params.refresh_token)) ?? undefined;
  }
  return undefined;
}
