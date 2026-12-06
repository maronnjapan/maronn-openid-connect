import {
  parseClientRegistrationBody,
  type ParsedClientRegistration,
} from '@maronn-openid-connect/experimental/dynamic-client-registration';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'parse',
  label: 'JSON のメタデータを読み取る',
  spec: 'RFC 7591 §3.1',
  function: 'parseRegistrationRequest',
  consumes: [],
  produces: ['registration'],
  removable: false,
});

/** What the step reads from the request (registrationBodyOf() of ../request.ts). */
export interface RegistrationBodyInput {
  /** The body; null when it could not be read. */
  body: string | null;
}

/**
 * JSON のボディからメタデータを読み取って返す。
 *
 * メディアタイプと、`Content-Length` が宣言する大きさは、前のステップ（`checkRegistrationRequestHeaders()`）が確かめてある。
 * ヘッダーの値は偽れるので、ボディそのものの UTF-8 のバイト数を `maxRegistrationBodyBytes` と比べる最終的な判定は、`parseClientRegistrationBody()` が行う。
 * `parseClientRegistrationBody()` は JSON の形も確かめ、`software_statement`（RFC 7591 §2.3）をそれ以外のメタデータから分けて返す。
 *
 * ボディを読めなかったとき（`null`）は投げるので、`respondRegistrationError()` が 500 の `server_error` で応答する。
 *
 * @spec RFC 7591 §3.1
 * @throws {ClientRegistrationError} `invalid_client_metadata`: ボディが上限のバイト数を超えるとき、JSON として読めないとき、JSON のオブジェクトでないとき
 * @throws {ClientRegistrationError} `invalid_software_statement`: `software_statement` が文字列でないとき
 * @throws {Error} ボディを読めなかったとき
 */
export function parseRegistrationRequest(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  input: RegistrationBodyInput,
): ParsedClientRegistration {
  if (input.body === null) {
    throw new Error('The body of the registration request could not be read');
  }
  return parseClientRegistrationBody(input.body, { maxBodyBytes: deps.dynamicClientRegistrationConfig.maxRegistrationBodyBytes });
}
