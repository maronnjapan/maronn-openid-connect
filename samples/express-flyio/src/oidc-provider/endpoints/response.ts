/**
 * What an endpoint answers, as the steps describe it.
 *
 * A step never builds the response of a framework: it returns an
 * EndpointResponse, and the edge turns it into the response of its framework
 * (sendResponse() of endpoints/handler.ts in Hono, Express and Fastify;
 * toResponse() in Next.js).
 */

/** The status, the headers and the body of an endpoint's answer. */
export interface EndpointResponse {
  status: number;
  /** A JSON body (application/json). */
  body?: object;
  /** A raw body with its own Content-Type in headers (a signed JWT, application/jwt). */
  text?: string;
  headers?: Record<string, string>;
}

/**
 * Headers a step decides for whatever response the request gets: the answer
 * of the last step, a response a step returns early or the error response
 * (the DPoP-Nonce of the dpop feature, RFC 9449 §8). The handler declares
 * them before its first step and passes them to the steps that set them; the
 * edge puts them on the response, over the headers of the response itself.
 */
export type ResponseHeaders = Record<string, string>;
