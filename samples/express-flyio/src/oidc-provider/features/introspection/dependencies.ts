import type {
  IntrospectionAccessTokenResolver,
  IntrospectionRefreshTokenResolver,
} from '../../core/index.js';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    introspectionAccessTokenResolver: IntrospectionAccessTokenResolver;
    introspectionRefreshTokenResolver: IntrospectionRefreshTokenResolver;
  }
}
