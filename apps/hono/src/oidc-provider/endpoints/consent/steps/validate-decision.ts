import type { ConsentOutcome } from '../screen.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'validate-decision',
  endpoint: 'consent',
  kind: 'validate',
  label: '明示的な承認を求める',
  spec: 'OIDC Core 1.0 §3.1.2.4',
  function: 'validateConsentDecision',
  consumes: ['action'],
  produces: [],
  removable: false,
});

export function validateConsentDecision(action: string): ConsentOutcome | undefined {
  return action === 'approve' ? undefined : { kind: 'invalid_decision' };
}
