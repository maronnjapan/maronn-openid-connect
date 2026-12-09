/**
 * What the provider keeps at the edge: the values that read the Request of a
 * Route Handler, which the functions below the handlers must not take.
 *
 * provider.ts builds it (`edge`). Only the authorization endpoint uses it, to
 * build what the session resolver reads (sessionRequestInputOf()).
 */
import type { CustomSessionRequestInput, SessionRequestInput } from './session';

export interface ProviderEdge {
  /**
   * Take the members an app added to SessionRequestInput (session.ts) out of
   * the request. Without added members it returns an empty object.
   */
  customSessionRequestInputOf: (request: Request) => CustomSessionRequestInput;
}

/**
 * 認可リクエストから、セッションのリゾルバが読む値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、アプリが `SessionRequestInput`（session.ts）に足した値である。
 * アプリが足した値は、provider.ts の `customSessionRequestInputOf()` で取り出す（`edge.customSessionRequestInputOf`）。
 * `Cookie` ヘッダーの値は、その関数が返した値より後に入れるので、必ずリクエストのものになる。
 */
export function sessionRequestInputOf(request: Request, edge: ProviderEdge): SessionRequestInput {
  return { ...edge.customSessionRequestInputOf(request), cookie: request.headers.get('Cookie') };
}
