/**
 * The dependencies the introspection feature adds to the provider's steps
 * (its context hook in feature.ts puts them in).
 */
import type {
  IntrospectionAccessTokenResolver,
  IntrospectionRefreshTokenResolver,
} from '@maronn-openid-connect/core';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** The access tokens the introspection endpoint looks a presented token up in (RFC 7662). */
    introspectionAccessTokenResolver: IntrospectionAccessTokenResolver;
    /** The refresh tokens the introspection endpoint looks a presented token up in (RFC 7662). */
    introspectionRefreshTokenResolver: IntrospectionRefreshTokenResolver;
  }
}
