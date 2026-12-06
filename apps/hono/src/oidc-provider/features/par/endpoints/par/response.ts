/**
 * What the pushed authorization request endpoint answers, and the failure a
 * step answers with a fixed response.
 */
import type { EndpointResponse } from '../../../../endpoints/response.js';

/** What the pushed authorization request endpoint answers; the edge turns it into HTTP (sendResponse() / toResponse()). */
export type ParEndpointResponse = EndpointResponse;

/** A failure a step answers with a fixed response (a malformed request). */
export class ParEndpointError extends Error {
  constructor(readonly response: ParEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'pushed authorization request endpoint error'));
    this.name = 'ParEndpointError';
  }
}
