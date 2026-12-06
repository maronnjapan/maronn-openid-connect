/**
 * The edge of the UserInfo endpoint: what its steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js.
 */
import type { UserInfoRequestInput } from './steps/parse-access-token.js';

/**
 * UserInfo リクエストから、HTTP メソッド、`Authorization` と `Content-Type` のヘッダーと、ボディを取り出して返す。
 *
 * ボディは、このリクエストで一度だけ読む。
 * Bearer のステップと機能のステップ（dpop）が同じボディを見るので、ハンドラーは最初のブロックの前でこれを一度だけ呼び、返った値を両方のステップに渡す。
 * 読めなかったときは null を入れ、どう応答するかはステップが決める。
 */
export async function userInfoRequestOf(request: Request): Promise<UserInfoRequestInput> {
  return {
    method: request.method,
    authorization: request.headers.get('Authorization'),
    contentType: request.headers.get('Content-Type'),
    body: await request.text().catch(() => null),
  };
}
