import { UserInfoEndpointError, type UserInfoChallenges } from '../../../endpoints/userinfo/response';
import { step } from '../../../endpoints/step';
import { dpopSigningAlgsOf } from '../config';
import { ambiguousUserInfoRequestError, userInfoEndpointErrorOf } from '../error-responses';
import { DpopError } from '../errors';
import { readDpopProofHeader, verifyDpopRequestProof, type DpopProofInput } from '../proof';
import {
  DPOP_AUTHENTICATION_SCHEME,
  dpopChallengeOf,
  namesBearerAndDpopSchemes,
  readDpopAuthorization,
  validateDpopCredentials,
} from '../resource';
import { provideDpopNonce, resourceServerNonceOf } from '../server-nonce';
import type { ProviderDependencies } from '../../../dependencies';
import type { ResponseHeaders } from '../../../endpoints/response';
import type { UserInfoRequestInput } from '../../../endpoints/userinfo/steps/parse-access-token';

export const meta = step({
  id: 'read-dpop-access-token',
  endpoint: 'userinfo',
  feature: 'dpop',
  kind: 'parse',
  label: 'DPoP のチャレンジを並べ、DPoP スキームのアクセストークンを読んで DPoP proof を検証する',
  spec: 'RFC 9449 §7.1 / §7.2 / §4.3 / §9',
  function: 'readDpopUserInfoRequest',
  consumes: ['request', 'responseHeaders', 'userInfoRequest', 'challenges'],
  produces: ['dpopAccessToken', 'dpopJkt'],
  removable: false,
  before: ['parse-access-token'],
});

export async function readDpopUserInfoRequest(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret' | 'clientAssertionJtiStore'>,
  input: UserInfoRequestInput,
  proofInput: DpopProofInput,
  challenges: UserInfoChallenges,
  responseHeaders: ResponseHeaders,
): Promise<{ dpopAccessToken: string | undefined; dpopJkt: string | undefined }> {
  // [^dpop.read-dpop-access-token.1]
  challenges.offered.push(dpopChallengeOf(dpopSigningAlgsOf(deps.config)));
  const authorization = input.authorization ?? undefined;
  if (namesBearerAndDpopSchemes(authorization)) {
    // [^dpop.read-dpop-access-token.2]
    throw ambiguousUserInfoRequestError();
  }
  const credentials = readDpopAuthorization(authorization);
  if (credentials === undefined) return { dpopAccessToken: undefined, dpopJkt: undefined };

  // [^dpop.read-dpop-access-token.3]
  challenges.scheme = DPOP_AUTHENTICATION_SCHEME;
  // [^dpop.read-dpop-access-token.4]
  const nonceServer = resourceServerNonceOf(deps.config);
  if (nonceServer !== undefined) await provideDpopNonce(deps, nonceServer, responseHeaders);
  try {
    if (formBodyHasAccessToken(input)) {
      // [^dpop.read-dpop-access-token.5]
      throw ambiguousUserInfoRequestError();
    }
    const accessToken = validateDpopCredentials(credentials);
    // [^dpop.read-dpop-access-token.6]
    const proof = readDpopProofHeader(proofInput.dpop);
    if (proof === undefined) {
      throw new DpopError('invalid_dpop_proof', 'A DPoP proof is required with the DPoP authorization scheme');
    }
    const dpopJkt = await verifyDpopRequestProof(deps, proof, { method: proofInput.method, path: '/userinfo', accessToken, nonceServer });
    return { dpopAccessToken: accessToken, dpopJkt };
  } catch (error) {
    throw userInfoEndpointErrorOf(error);
  }
}

function formBodyHasAccessToken(input: UserInfoRequestInput): boolean {
  if (input.method !== 'POST') return false;
  const mediaType = (input.contentType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (mediaType !== 'application/x-www-form-urlencoded') return false;
  if (input.body === null) {
    throw new UserInfoEndpointError({ status: 400, body: { error: 'invalid_request' } });
  }
  return new URLSearchParams(input.body).getAll('access_token').some((value) => value !== '');
}
