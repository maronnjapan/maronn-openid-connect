export type AuthorizationResponseType =
  | 'code'
  | 'id_token'
  | 'id_token token'
  | 'code id_token'
  | 'code token'
  | 'code id_token token';

export const IMPLICIT_RESPONSE_TYPES = ['id_token', 'id_token token'] as const satisfies readonly AuthorizationResponseType[];

export const HYBRID_RESPONSE_TYPES = ['code id_token', 'code token', 'code id_token token'] as const satisfies readonly AuthorizationResponseType[];

export type ResponseTypeValue = 'code' | 'id_token' | 'token';

const RESPONSE_TYPE_VALUE_ORDER: readonly string[] = ['code', 'id_token', 'token'];

export function normalizeResponseType(responseType: string): string {
  const rank = (value: string): number => {
    const index = RESPONSE_TYPE_VALUE_ORDER.indexOf(value);
    return index === -1 ? RESPONSE_TYPE_VALUE_ORDER.length : index;
  };
  return responseType
    .split(' ')
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
    .join(' ');
}

export function responseTypeIncludes(
  responseType: string | undefined,
  value: ResponseTypeValue,
): boolean {
  return responseType !== undefined && responseType.split(' ').includes(value);
}

export function isImplicitResponseType(responseType: string | undefined): boolean {
  if (responseType === undefined) return false;
  return (IMPLICIT_RESPONSE_TYPES as readonly string[]).includes(normalizeResponseType(responseType));
}

export function isHybridResponseType(responseType: string | undefined): boolean {
  if (responseType === undefined) return false;
  return (HYBRID_RESPONSE_TYPES as readonly string[]).includes(normalizeResponseType(responseType));
}

export function defaultResponseModeOf(responseType: string): 'query' | 'fragment' {
  return responseTypeIncludes(responseType, 'token') || responseTypeIncludes(responseType, 'id_token')
    ? 'fragment'
    : 'query';
}
