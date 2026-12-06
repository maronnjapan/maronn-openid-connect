/**
 * EXTENSION (dpop): the edge of the dpop feature, what its steps read from
 * the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them.
 */
import type { DpopProofInput } from './proof.js';

/**
 * リクエストから、HTTP メソッドと `DPoP` ヘッダーの値を取り出して返す。
 *
 * `DPoP` ヘッダーが無ければ、`proof` を null にする。
 * 同じヘッダーが二つ以上あれば、`, ` でつないだ一つの値になる（Fetch Standard の `Headers.get()`）。
 * 一つの DPoP proof であることは、ステップが確かめる（`readDpopProofHeader()`）。
 */
export function dpopProofOf(request: Request): DpopProofInput {
  return { method: request.method, proof: request.headers.get('DPoP') };
}
