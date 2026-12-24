import type {
  IntrospectionAccessTokenResolver,
  IntrospectionRefreshTokenResolver,
} from '../../core';

declare module '../../dependencies' {
  interface ProviderDependencies {
    introspectionAccessTokenResolver: IntrospectionAccessTokenResolver;
    introspectionRefreshTokenResolver: IntrospectionRefreshTokenResolver;
  }
}
