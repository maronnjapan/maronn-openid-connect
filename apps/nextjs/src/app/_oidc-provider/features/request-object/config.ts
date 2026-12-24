declare module '../../config' {
  interface ProviderConfig {
    allowUnsignedRequestObject: boolean;
    requestObjectSigningAlgValuesSupported: readonly string[];
    requestUriParameterSupported: boolean;
    requireRequestUriRegistration: boolean;
    allowInsecureRequestUri: boolean;
    requestUriTimeoutMs: number;
    requestUriMaxBytes: number;
    requestUriMaxLength: number;
  }
}

export {};
