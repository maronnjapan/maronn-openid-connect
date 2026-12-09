/**
 * What an app does to find its sessions by another value of the request than
 * the Cookie header: it adds a member to SessionRequestInput (session.ts).
 */
declare module '../../src/oidc-provider/session.js' {
  interface SessionRequestInput {
    /** The value of the X-Device-Id header; null when the request has none. */
    deviceId: string | null;
  }
}

export {};
