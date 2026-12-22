/**
 * The contract between a framework and the endpoints of the provider.
 *
 * A request goes through three steps, and only the first and the last know
 * the framework:
 *
 *   1. The file of the framework (hono.ts) turns the request of the framework
 *      into a ProviderRequest (edge.ts): the standard Request and the values
 *      of the runtime.
 *   2. serveRoute() (serve.ts) answers it with the ProviderRoute of its path:
 *      CORS, the methods of the path, the dependencies, and then the
 *      EndpointHandler of the method. The answer is a standard Response.
 *   3. The file of the framework writes that Response to the framework.
 *
 * An endpoint exports its ProviderRoute (tokenRoute of token/pipeline.ts,
 * loginRoute of login/page.tsx). Its handlers take the values of the request
 * out with a mapper (request.ts), run the steps with them, and turn what the
 * steps return into a Response. Neither this file nor any endpoint imports a
 * framework, so the same endpoints run on every one of them.
 */
import type { ProviderDependencies } from '../dependencies.js';
import type { ProviderEdge } from '../edge.js';
import type { EndpointResponse, ResponseHeaders } from './response.js';

export type { ProviderDependencies } from '../dependencies.js';
export type { ProviderEdge } from '../edge.js';
export type { EndpointResponse, ResponseHeaders } from './response.js';
export type { TokenBinding } from '../token-binding.js';

/** What the provider hands to the handler of an endpoint for one request. */
export interface EndpointInput {
  /** The request, of which a mapper (request.ts) takes out the values the steps read. */
  request: Request;
  /** The dependencies of the provider for this request (createProviderDependencies() of app.ts). */
  deps: ProviderDependencies;
  /** The functions of the app that read the Request, which the steps must not take (edge.ts). */
  edge: ProviderEdge;
}

/** Answers the requests of one HTTP method of a route. */
export type EndpointHandler<Input extends EndpointInput = EndpointInput> = (input: Input) => Response | Promise<Response>;

/** One path the provider answers. */
export interface ProviderRoute<Input extends EndpointInput = EndpointInput> {
  /** The path, without a trailing slash and without parameters. */
  path: string;
  /**
   * The handler of each HTTP method the path accepts. The handler of GET
   * answers HEAD too, and any other method is answered with 405.
   */
  handlers: {
    readonly GET?: EndpointHandler<Input>;
    readonly POST?: EndpointHandler<Input>;
  };
  /**
   * 'protected': the CORS policy of the token endpoint (the origins of
   * OidcProviderOptions.corsOrigins). 'public': the CORS policy of the
   * discovery document and the JWKS (every origin may GET it). Leave it out
   * for a page the browser navigates to.
   */
  cors?: 'protected' | 'public';
}

/**
 * レスポンスの記述から、レスポンスを作って返す。
 *
 * ヘッダーは `responseHeaders`（途中のステップが決めたもの。`DPoP-Nonce` など）、`response.headers` の順に付けるので、同じ名前なら `response.headers` の値になる。
 * ボディは、`text` があればそのまま、なければ `body` を JSON にし、どちらもなければ空にする。
 */
export function toResponse(response: EndpointResponse, responseHeaders: ResponseHeaders = {}): Response {
  const headers = new Headers(responseHeaders);
  for (const [name, value] of Object.entries(response.headers ?? {})) {
    headers.set(name, value);
  }
  if (response.text !== undefined) {
    return new Response(response.text, { status: response.status, headers });
  }
  if (response.body === undefined) {
    return new Response(null, { status: response.status, headers });
  }
  return Response.json(response.body, { status: response.status, headers });
}
