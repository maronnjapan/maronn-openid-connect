import { isSameOriginFormPost, CROSS_ORIGIN_FORM_POST_MESSAGE, type FormPostOrigin } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { ConsentError } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'reject-cross-origin-post',
  endpoint: 'consent',
  kind: 'validate',
  label: '別オリジンからのフォーム POST を拒否する',
  function: 'rejectCrossOriginFormPost',
  consumes: ['input'],
  produces: [],
  removable: false,
});

export function rejectCrossOriginFormPost(
  deps: Pick<ProviderDependencies, 'config'>,
  origin: FormPostOrigin,
): ConsentError | undefined {
  const sameOrigin = isSameOriginFormPost(origin, deps.config.issuer);
  return sameOrigin ? undefined : { kind: 'error', error: CROSS_ORIGIN_FORM_POST_MESSAGE, statusCode: 403 };
}
