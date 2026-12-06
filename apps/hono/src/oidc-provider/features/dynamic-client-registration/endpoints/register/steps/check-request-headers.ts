import type { ProviderDependencies } from '../../../../../dependencies.js';
import { RegistrationEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'check-request-headers',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'validate',
  label: 'ボディを読む前にヘッダーを確かめる',
  spec: 'RFC 7591 §3.1',
  function: 'checkRegistrationRequestHeaders',
  consumes: [],
  produces: [],
  removable: false,
});

/** What the step reads from the request (registrationHeadersOf() of ../request.ts). */
export interface RegistrationHeadersInput {
  /** The Content-Type header; null when absent. */
  contentType: string | null;
  /** The Content-Length header, the size of the body the client declares; null when absent. */
  contentLength: string | null;
}

/**
 * メディアタイプが `application/json` なら true を返す。
 *
 * `Content-Type` の値の `;` より前の部分を小文字にして比べるので、`charset` などのパラメータが付いていても true を返す。
 * 登録リクエストのボディは `application/json` でなければならない（RFC 7591 §3.1）。
 *
 * @spec RFC 7591 §3.1
 */
function isJson(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/json';
}

/**
 * ボディを読む前に、登録リクエストのヘッダーを確かめる。
 *
 * 登録リクエストのボディは `application/json` でなければならない（RFC 7591 §3.1）。
 * `charset` などのパラメータは付いていてもよい。
 * メディアタイプを限ると、CORS のプリフライトなしで送れる別オリジンの `text/plain` のフォーム送信で、JSON の形をしたボディを作られることも防げる。
 *
 * `Content-Length` が `maxRegistrationBodyBytes` より大きい値を宣言していれば拒否するので、ボディを読む次のステップ（`[parse-request]`）は、大きすぎるリクエストをメモリに読み込まずに済む。
 * ヘッダーの値は偽れるので、最終的な判定は、ボディそのものの UTF-8 のバイト数で `parseRegistrationRequest()` が行う。
 *
 * @spec RFC 7591 §3.1
 * @throws {RegistrationEndpointError} 400 の `invalid_client_metadata`: `Content-Type` が `application/json` でないとき、または `Content-Length` が上限を超えるとき
 */
export function checkRegistrationRequestHeaders(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  input: RegistrationHeadersInput,
): void {
  if (!isJson(input.contentType ?? '')) {
    throw new RegistrationEndpointError({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'registration requests must use application/json' },
    });
  }
  const declaredLength = Number(input.contentLength ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > deps.dynamicClientRegistrationConfig.maxRegistrationBodyBytes) {
    throw new RegistrationEndpointError({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'request body must not exceed the configured maximum size' },
    });
  }
}
