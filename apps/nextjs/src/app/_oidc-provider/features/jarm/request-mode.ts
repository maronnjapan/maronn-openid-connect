export const JARM_SUPPORTED_RESPONSE_MODES = ['query.jwt', 'jwt'] as const;

export const JARM_RESPONSE_PARAM = 'response';

export type JarmResponseModeResolution =
  | { kind: 'jarm'; mode: 'query.jwt' }
  | { kind: 'plain' }
  | { kind: 'unsupported-jwt-mode'; requested: string };

export function resolveJarmResponseMode(params: object): JarmResponseModeResolution {
  // [^jarm.request-mode.1]
  const responseMode = (params as { response_mode?: unknown })['response_mode'];
  if (typeof responseMode !== 'string') {
    return { kind: 'plain' };
  }
  if ((JARM_SUPPORTED_RESPONSE_MODES as readonly string[]).includes(responseMode)) {
    return { kind: 'jarm', mode: 'query.jwt' };
  }
  if (responseMode.endsWith('.jwt')) {
    return { kind: 'unsupported-jwt-mode', requested: responseMode };
  }
  return { kind: 'plain' };
}
