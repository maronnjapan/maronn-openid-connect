/**
 * The value the JWT introspection response reads from a request, as the step
 * of the feature takes it.
 *
 * A mapper only takes the value out of the request: it does not
 * check it, reads no dependency and never throws. The step checks the value
 * (steps/sign-response.ts).
 */
import type { ProviderRequest } from '../../http.js';

/**
 * イントロスペクションリクエストから、`Accept` ヘッダーの値を取り出す。
 *
 * `Accept` ヘッダーが無ければ `null` を返す。
 */
export function introspectionAcceptOf(request: ProviderRequest): string | null {
  return request.headers.accept ?? null;
}
