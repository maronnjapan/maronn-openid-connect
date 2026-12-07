/**
 * The values the OP session of a request is looked up by.
 *
 * The edge takes them out of the request (sessionRequestInputOf() of
 * endpoints/authorize/request.ts), and the authorize steps that look for the
 * session (authenticate-silently, reuse-session) hand them to the
 * sessionResolver of the dependencies, so the resolver never sees the
 * Request of a framework.
 */
import type { SessionResolver } from '@maronn-openid-connect/core';

/**
 * ログイン中の OP のセッションを探すために、リクエストから取り出す値。
 *
 * 既定は `Cookie` ヘッダーだけで、既定のリゾルバ（resolvers.ts）も、その `session_id` だけを読む。
 * ほかの値でもセッションを探すときは、次の 3 つで値を足す。
 * 1. `declare module` で、この型に項目を足す。
 * 2. その値を `Request` から取り出す関数（`customSessionRequestInputOf`）を、縁に渡す（Hono は `createApp()` / `applyOidc()` のオプション、Next.js は provider.ts の同じ名前の関数）。
 * 3. その値を読むリゾルバを、`sessionResolver` に渡す。
 *
 * 項目を足したのに取り出す関数を渡さなければ、型検査で落ちる。
 * `cookie` は、取り出す関数の値で上書きされない。
 */
export interface SessionRequestInput {
  /** `Cookie` ヘッダーの値。無ければ null。 */
  cookie: string | null;
}

/** 利用者が `SessionRequestInput` に足した値（`cookie` 以外の項目）。 */
export type CustomSessionRequestInput = Omit<SessionRequestInput, 'cookie'>;

/** OP が使うセッションのリゾルバ。リクエストから取り出した値（`SessionRequestInput`）でセッションを探す。 */
export type ProviderSessionResolver = SessionResolver<SessionRequestInput>;
