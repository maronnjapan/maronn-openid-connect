import type { AuthTransaction } from '../../core/index.js';
import type { ProviderDependencies } from '../../dependencies.js';

export interface LoginMethod<TDisplay = unknown> {
  readonly id: string;
  describe(
    deps: ProviderDependencies,
    input: { transactionId: string; transaction: AuthTransaction },
  ): Promise<TDisplay | undefined>;
}

export interface LoginMethodDisplay {
  id: string;
  display: unknown;
}
