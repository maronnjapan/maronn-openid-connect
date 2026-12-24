import { sanitizeErrorDescription } from '../internal/index.js';

export type WagDraft02ErrorCode =
  | 'invalid_request'
  | 'invalid_grant'
  | 'invalid_scope'
  | 'invalid_target';

export type WagDraft02ErrorActor = 'administrator' | 'platform';

const ACTOR_PREFIX: Record<WagDraft02ErrorActor, string> = {
  administrator: 'An administrator of the authorization server must act',
  platform: 'The platform must act',
};

export class WagDraft02Error extends Error {
  readonly code: WagDraft02ErrorCode;
  readonly actor: WagDraft02ErrorActor;
  readonly errorDescription: string;

  constructor(code: WagDraft02ErrorCode, actor: WagDraft02ErrorActor, reason: string) {
    const sanitized = sanitizeErrorDescription(`${ACTOR_PREFIX[actor]}: ${reason}`);
    super(sanitized);
    this.name = 'WagDraft02Error';
    this.code = code;
    this.actor = actor;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 {
    return 400;
  }
}
