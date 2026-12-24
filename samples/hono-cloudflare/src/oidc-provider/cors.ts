import { features } from './features/enabled.js';
import { corsHeadersOf } from './features/feature.js';
import type { ProviderRequest } from './http.js';

export type CorsOrigins = string | readonly string[];

export interface CorsPolicy {
  origins: CorsOrigins;
  allowMethods: readonly string[];
  allowHeaders: readonly string[];
  exposeHeaders?: readonly string[];
  maxAge: number;
}

export function corsPolicyOf(cors: 'protected' | 'public', corsOrigins: CorsOrigins): CorsPolicy {
  if (cors === 'public') {
    return { origins: '*', allowMethods: ['GET', 'OPTIONS'], allowHeaders: ['Content-Type'], maxAge: 600 };
  }
  const featureHeaders = corsHeadersOf(features);
  return {
    origins: corsOrigins,
    allowMethods: ['POST', 'GET', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type', ...featureHeaders.allowHeaders],
    exposeHeaders: featureHeaders.exposeHeaders,
    maxAge: 600,
  };
}

export function corsHeaders(request: ProviderRequest, policy: CorsPolicy): Record<string, string> {
  const origin = resolveCorsOrigin(request.headers.origin, policy.origins);
  return {
    ...(origin && { 'Access-Control-Allow-Origin': origin }),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': policy.allowMethods.join(','),
    'Access-Control-Allow-Headers': policy.allowHeaders.join(','),
    ...(policy.exposeHeaders?.length && { 'Access-Control-Expose-Headers': policy.exposeHeaders.join(',') }),
    'Access-Control-Max-Age': String(policy.maxAge),
  };
}

export function resolveCorsOrigin(requestOrigin: string | undefined, allowed: CorsOrigins): string | undefined {
  if (typeof allowed === 'string') return allowed;
  if (requestOrigin && allowed.includes(requestOrigin)) return requestOrigin;
  return undefined;
}
