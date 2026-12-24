export {};

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    dpopNonceSecret: string | undefined;
  }
}
