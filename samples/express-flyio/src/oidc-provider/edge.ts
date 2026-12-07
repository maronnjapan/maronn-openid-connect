/**
 * What only the edge uses: the functions of the app that take the incoming
 * Request. They stay out of ProviderDependencies, which the shared steps take
 * and which never holds the Request of a framework.
 *
 * setRequestContext() of app.ts puts the edge in the request context, next to
 * the dependencies, and a handler takes it with edgeOf()
 * (endpoints/handler.ts). Only the function that holds the blocks of
 * /authorize takes it: sessionRequestInputOf() of
 * endpoints/authorize/request.ts calls it to take the values the session
 * resolver looks the OP session up by out of the request.
 */
import type { CustomSessionRequestInput } from './session.js';

/** 縁だけが使う、`Request` を受け取る利用者の関数。 */
export interface ProviderEdge {
  /**
   * `SessionRequestInput`（session.ts）に `cookie` のほかに足した値を、リクエストから取り出して返す。
   * 足していなければ、空のオブジェクトを返す。
   */
  customSessionRequestInputOf: (request: Request) => CustomSessionRequestInput;
}
