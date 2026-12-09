/**
 * What the provider keeps at the edge: the values that read the Request of a
 * Route Handler, which the steps must not take.
 *
 * provider.ts builds it (`edge`) next to the dependencies. Only the
 * authorization endpoint takes it: its mapper
 * (endpoints/authorize/request.ts) uses customSessionRequestInputOf to build
 * what the session resolver reads.
 */
import type { CustomSessionRequestInput } from './session';

export interface ProviderEdge {
  /**
   * Take the members an app added to SessionRequestInput (session.ts) out of
   * the request. Without added members it returns an empty object.
   */
  customSessionRequestInputOf: (request: Request) => CustomSessionRequestInput;
}
