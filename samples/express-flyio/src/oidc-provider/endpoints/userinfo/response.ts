export interface UserInfoEndpointResponse {
  status: number;
  body?: object;
  text?: string;
  headers?: Record<string, string>;
}

export interface UserInfoChallenge {
  readonly scheme: string;
  readonly parameters: readonly string[];
}

export const BEARER_CHALLENGE: UserInfoChallenge = { scheme: 'Bearer', parameters: ['realm="UserInfo"'] };

export interface UserInfoChallenges {
  readonly offered: UserInfoChallenge[];
  scheme: string;
}

export interface UserInfoChallengeError {
  readonly error: string;
  readonly errorDescription?: string;
  readonly everyScheme?: boolean;
}

export class UserInfoEndpointError extends Error {
  constructor(
    readonly response: UserInfoEndpointResponse,
    readonly challenge?: 'without-error' | UserInfoChallengeError,
  ) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'userinfo endpoint error'));
    this.name = 'UserInfoEndpointError';
  }
}

export function userInfoChallengeHeader(
  challenges: UserInfoChallenges,
  error: 'without-error' | UserInfoChallengeError,
): string {
  return challenges.offered
    .map((challenge) => {
      const parameters = [...challenge.parameters];
      if (error !== 'without-error' && (error.everyScheme === true || challenge.scheme === challenges.scheme)) {
        parameters.push(`error="${error.error}"`);
        if (error.errorDescription !== undefined) parameters.push(`error_description="${error.errorDescription}"`);
      }
      return parameters.length === 0 ? challenge.scheme : `${challenge.scheme} ${parameters.join(', ')}`;
    })
    .join(', ');
}
