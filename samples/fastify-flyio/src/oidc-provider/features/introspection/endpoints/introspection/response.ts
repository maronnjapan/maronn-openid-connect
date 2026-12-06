/**
 * What the introspection endpoint answers, and the failure a step answers with
 * a fixed response.
 */
import type { EndpointResponse } from '../../../../endpoints/response.js';

/**
 * What the introspection endpoint answers: a JSON body, or the signed JWT of
 * RFC 9701 as a raw body with its own Content-Type. respondIntrospection()
 * adds the no-store pair every answer carries.
 */
export type IntrospectionEndpointResponse = EndpointResponse;

/** A failure a step answers with a fixed response (a malformed request). */
export class IntrospectionEndpointError extends Error {
  constructor(readonly response: IntrospectionEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'introspection endpoint error'));
    this.name = 'IntrospectionEndpointError';
  }
}
