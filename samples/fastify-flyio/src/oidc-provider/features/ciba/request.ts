/**
 * the values the endpoints of the ciba feature read from a
 * request (the mappers of the backchannel authentication endpoint and of the
 * authentication device screens).
 *
 * A mapper only takes the values out of the request: it does not
 * check them, reads no dependency and never throws. The steps check the
 * values (endpoints/backchannel-authentication/steps/parse-request.ts and
 * endpoints/ciba/steps/).
 */
import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { BackchannelAuthenticationRequestInput } from './endpoints/backchannel-authentication/steps/parse-request.js';
import type {
  CibaDecisionSubmission,
  CibaDeviceRequestInput,
  CibaLoginSubmission,
} from './endpoints/ciba/outcome.js';

/**
 * バックチャネル認証リクエストから、`Content-Type` と `Authorization` のヘッダーの値と、ボディの文字列を取り出す。
 *
 * ボディは一度だけ読む。
 * 読めなかったときは、ボディを `null` にする。
 */
export async function backchannelAuthenticationRequestOf(request: ProviderRequest): Promise<BackchannelAuthenticationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}

/**
 * GET `/ciba` のリクエストから、認証デバイスの画面の表示に使う値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値である。
 * ヘッダーがなければ、値を `null` にする。
 */
export function cibaDeviceRequestOf(request: ProviderRequest): CibaDeviceRequestInput {
  return { cookie: request.headers.cookie ?? null };
}

/**
 * POST `/ciba/login` のリクエストから、ログインフォームの送信の値を取り出して返す。
 *
 * 取り出すのは、`cibaDeviceRequestOf()` の値と、フォームの `login_transaction_id`、`csrf_token`、`username`、`password` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、どのフィールドも空文字列にする。
 */
export async function cibaLoginSubmissionOf(request: ProviderRequest): Promise<CibaLoginSubmission> {
  const form = await formOf(request);
  return {
    ...cibaDeviceRequestOf(request),
    loginTransactionId: formFieldOf(form, 'login_transaction_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    username: formFieldOf(form, 'username'),
    password: formFieldOf(form, 'password'),
  };
}

/**
 * POST `/ciba/approve` のリクエストから、承認か拒否のフォームの送信の値を取り出して返す。
 *
 * 取り出すのは、`cibaDeviceRequestOf()` の値と、フォームの `auth_req_id`、`csrf_token`、`decision` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、どのフィールドも空文字列にする。
 */
export async function cibaDecisionSubmissionOf(request: ProviderRequest): Promise<CibaDecisionSubmission> {
  const form = await formOf(request);
  return {
    ...cibaDeviceRequestOf(request),
    authReqId: formFieldOf(form, 'auth_req_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}
