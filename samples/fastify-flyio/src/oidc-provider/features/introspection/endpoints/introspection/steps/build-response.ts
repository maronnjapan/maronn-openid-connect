import {
  type ResolvedIntrospectionToken,
  isIntrospectionTokenActive,
  buildIntrospectionResponse,
  INACTIVE_INTROSPECTION_RESPONSE,
  type IntrospectionResponse,
} from '../../../../../core/index.js';
import { step } from '../../../../../endpoints/step.js';
import { withTokenBinding } from '../../../../../token-binding.js';

export const meta = step({
  id: 'build-response',
  endpoint: 'introspection',
  feature: 'introspection',
  kind: 'transform',
  label: 'トークンの情報をまとめる（有効かどうか）',
  spec: 'RFC 7662 §2.2',
  function: 'describeIntrospectedToken',
  consumes: ['resolved'],
  produces: ['introspection'],
  removable: false,
});

export function describeIntrospectedToken(resolved: ResolvedIntrospectionToken | null): IntrospectionResponse {
  if (resolved !== null && isIntrospectionTokenActive(resolved)) {
    const response = buildIntrospectionResponse(resolved);
    if (resolved.tokenType === 'access_token') return withTokenBinding(response, resolved.accessToken);
    return response;
  }
  return INACTIVE_INTROSPECTION_RESPONSE;
}
