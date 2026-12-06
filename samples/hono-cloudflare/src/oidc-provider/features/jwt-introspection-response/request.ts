/**
 * EXTENSION (jwt-introspection-response): the edge of the
 * jwt-introspection-response feature, what its step reads from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them.
 */
import type { IntrospectionJwtRequestInput } from './steps/sign-response.js';

/**
 * リクエストから、`Accept` ヘッダーの値を取り出して返す。
 *
 * `Accept` ヘッダーが無ければ、`accept` を null にする。
 * 署名付きの JWT を求めているかどうかは、ステップが確かめる（`acceptsIntrospectionJwt()`）。
 */
export function introspectionJwtRequestOf(request: Request): IntrospectionJwtRequestInput {
  return { accept: request.headers.get('Accept') };
}
