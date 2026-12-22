/**
 * What the provider keeps at the edge: the request as the file of the
 * framework hands it over (ProviderRequest), and the functions of the app
 * that read it (ProviderEdge), which the steps must not take.
 */
import type { CustomSessionRequestInput } from './session.js';
import type { Awaitable, ProviderStores } from './store.js';

/**
 * One request, as the file of the framework (hono.ts, express.ts or
 * fastify.ts) hands it to the provider: nothing in it belongs to a framework.
 */
export interface ProviderRequest {
  /** The request, as the Web-standard Request. */
  request: Request;
  /**
   * What the runtime gives the app beside the request: on Cloudflare Workers
   * the bindings of the Worker. Undefined on a runtime that has none. Only
   * createDatabase() (db/instance.ts) and the function form of the `storage`
   * option read it, and they know which bindings the app has.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  env?: any;
}

/**
 * The functions of the app that read the Request. A handler gets them next to
 * the dependencies (EndpointInput, endpoints/handler.ts). Only the
 * authorization endpoint takes them: its mapper
 * (endpoints/authorize/request.ts) uses customSessionRequestInputOf to build
 * what the session resolver reads.
 */
export interface ProviderEdge {
  /**
   * Take the members an app added to SessionRequestInput (session.ts) out of
   * the request. Without added members it returns an empty object.
   */
  customSessionRequestInputOf: (request: Request) => CustomSessionRequestInput;
}

/**
 * The option of createProvider() / applyOidc() that supplies
 * ProviderEdge.customSessionRequestInputOf: required once an app has added a
 * member to SessionRequestInput, and not needed before that.
 */
export type SessionRequestInputOption = keyof CustomSessionRequestInput extends never
  ? unknown
  : { customSessionRequestInputOf: ProviderEdge['customSessionRequestInputOf'] };

/**
 * The stores of a request, built from the ProviderRequest: the function form
 * of the `storage` option of createProvider() / applyOidc(). It reads the
 * values of the runtime (a binding, a connection), so it stays at the edge
 * and the steps only see the stores it returns.
 */
export type ProviderStoresFactory = (request: ProviderRequest) => Awaitable<ProviderStores>;
