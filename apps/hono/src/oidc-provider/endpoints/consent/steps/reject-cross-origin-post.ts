import { isSameOriginFormPost, CROSS_ORIGIN_FORM_POST_ERROR, CROSS_ORIGIN_FORM_POST_MESSAGE } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { ConsentError } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'reject-cross-origin-post',
  endpoint: 'consent',
  kind: 'validate',
  label: '別オリジンからのフォーム POST を拒否する',
  function: 'rejectCrossOriginFormPost',
  consumes: [],
  produces: [],
  removable: false,
});

/** What the step reads from the request (formPostOriginOf() of ../request.ts). */
export interface FormPostOriginInput {
  /** The Origin header the browser sent with the form; null when absent. */
  origin: string | null;
  /** The Sec-Fetch-Site header the browser sent with the form; null when absent. */
  secFetchSite: string | null;
}

/**
 * フォームの送信元が別オリジンなら 403 のエラー（`cross_origin_request`）を返す。
 *
 * 送信元は、ブラウザが付ける `Sec-Fetch-Site` と `Origin` のヘッダーで判定する（cookies.ts の `isSameOriginFormPost()`）。
 * `Origin` は、設定の `issuer` のオリジンと比べる。
 * OP 自身のページから送られたと判定したときは `undefined` を返す。
 * エラーは OP のエラーページに表示し、クライアントへはリダイレクトしない。
 */
export function rejectCrossOriginFormPost(
  deps: Pick<ProviderDependencies, 'config'>,
  input: FormPostOriginInput,
): ConsentError | undefined {
  const sameOrigin = isSameOriginFormPost(input, deps.config.issuer);
  return sameOrigin
    ? undefined
    : { kind: 'error', code: CROSS_ORIGIN_FORM_POST_ERROR, error: CROSS_ORIGIN_FORM_POST_MESSAGE, statusCode: 403 };
}
