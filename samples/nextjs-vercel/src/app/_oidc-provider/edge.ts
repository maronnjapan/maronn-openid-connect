/**
 * What the provider keeps at the edge: the functions of the app that read the
 * request, which the steps must not take.
 *
 * provider.ts builds them (`edge`) next to the dependencies, and a handler
 * gets both (EndpointInput, endpoints/handler.ts). Only the authorization
 * endpoint takes them: its mapper (endpoints/authorize/request.ts) uses
 * customSessionRequestInputOf to build what the session resolver reads.
 */
import type { ProviderRequest } from './http';
import type { CustomSessionRequestInput } from './session';

export interface ProviderEdge {
  /**
   * Take the members an app added to SessionRequestInput (session.ts) out of
   * the request. Without added members it returns an empty object.
   */
  customSessionRequestInputOf: (request: ProviderRequest) => CustomSessionRequestInput;
}
