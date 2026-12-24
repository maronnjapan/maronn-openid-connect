import { IntrospectionEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'introspection',
  feature: 'introspection',
  kind: 'parse',
  label: 'イントロスペクションリクエストを解析する',
  spec: 'RFC 7662 §2.1',
  function: 'parseIntrospectionRequest',
  consumes: ['request'],
  produces: ['params', 'authorization'],
  removable: false,
});

function isFormUrlEncoded(contentType: string): boolean {
  return contentType.toLowerCase().split(';')[0]?.trim() === 'application/x-www-form-urlencoded';
}

export interface IntrospectionRequestInput {
  contentType: string | null;
  authorization: string | null;
  body: string | null;
}

export function parseIntrospectionRequest(input: IntrospectionRequestInput): { params: Record<string, string>; authorization: string } {
  if (!isFormUrlEncoded(input.contentType ?? '')) {
    throw new IntrospectionEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Content-Type must be application/x-www-form-urlencoded' },
    });
  }
  if (input.body === null) throw new Error('The body of the introspection request could not be read');
  const body = Object.fromEntries(new URLSearchParams(input.body));
  const authorization = input.authorization ?? '';
  const params = Object.fromEntries(
    Object.entries(body).map(([k, v]) => [k, String(v)]),
  );
  return { params, authorization };
}
