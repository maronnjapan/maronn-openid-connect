import { UserInfoError } from '../../../core';
import { UserInfoEndpointError, userInfoChallengeHeader, type UserInfoChallenges } from '../response';
import { respondUserInfo } from './respond';
import { step } from '../../step';
import type { EndpointResponse } from '../../response';

export const meta = step({
  id: 'respond-error',
  endpoint: 'userinfo',
  kind: 'respond',
  label: '受け付ける認証スキームのチャレンジで応答する',
  spec: 'RFC 6750 §3 / RFC 9449 §7.2',
  function: 'respondUserInfoError',
  consumes: ['challenges'],
  produces: [],
  removable: false,
});

export function respondUserInfoError(error: unknown, challenges: UserInfoChallenges): EndpointResponse {
  if (error instanceof UserInfoEndpointError) {
    if (error.challenge === undefined) {
      return respondUserInfo(error.response);
    }
    return respondUserInfo({
      ...error.response,
      headers: { ...error.response.headers, 'WWW-Authenticate': userInfoChallengeHeader(challenges, error.challenge) },
    });
  }
  if (error instanceof UserInfoError) {
    return respondUserInfo({
      status: error.statusCode,
      body: { error: error.error, error_description: error.errorDescription },
      headers: {
        'WWW-Authenticate': userInfoChallengeHeader(challenges, {
          error: error.error,
          errorDescription: error.errorDescription,
        }),
      },
    });
  }
  return respondUserInfo({ status: 500, body: { error: 'server_error' } });
}
