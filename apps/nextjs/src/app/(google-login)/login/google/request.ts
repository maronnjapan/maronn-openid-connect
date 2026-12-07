/**
 * EXTENSION (google-login) — the edge of the Route Handler of the Google login
 * callback: the fields of the form, which the mappers of
 * _oidc-provider/features/google-login/endpoints/login-google/request.ts do
 * not take out of a Request.
 *
 * The Route Handler reads the form with readFormFields() of
 * _oidc-provider/http.ts and takes its fields out with
 * googleCallbackSubmissionOf().
 */
import type { GoogleCallbackSubmission } from '../../../_oidc-provider/features/google-login/endpoints/login-google/outcome';

/**
 * Google が POST したフォームの欄から、検証のステップが読む `credential` と `g_csrf_token` を取り出して返す。
 *
 * それぞれの欄の最初の値を返す。
 * 欄がないときと、値が文字列でないとき（ファイルのパート）は `undefined` を返し、検証のステップがないものとして拒否する。
 */
export function googleCallbackSubmissionOf(form: FormData): GoogleCallbackSubmission {
  return {
    credential: textOf(form.get('credential')),
    csrfToken: textOf(form.get('g_csrf_token')),
  };
}

/** 欄の値が文字列ならそのまま返し、ないときとファイルのときは `undefined` を返す。 */
function textOf(value: FormDataEntryValue | null): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
