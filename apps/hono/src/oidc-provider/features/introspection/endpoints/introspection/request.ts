/**
 * The edge of the introspection endpoint: what its steps read from the
 * request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js.
 */
import type { IntrospectionRequestInput } from './steps/parse-request.js';

/**
 * イントロスペクションリクエストから、`Content-Type` と `Authorization` のヘッダーと、ボディを取り出して返す。
 *
 * ボディは、このリクエストで一度だけ読む。
 * 読めなかったときは null を入れ、どう応答するかは `parseIntrospectionRequest()` が決める。
 */
export async function introspectionRequestOf(request: Request): Promise<IntrospectionRequestInput> {
  return {
    contentType: request.headers.get('Content-Type'),
    authorization: request.headers.get('Authorization'),
    body: await request.text().catch(() => null),
  };
}
