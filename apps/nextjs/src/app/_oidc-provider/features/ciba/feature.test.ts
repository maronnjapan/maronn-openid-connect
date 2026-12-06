import { describe, expect, it } from 'vitest';
import { createMapKvDatabase } from '../../../../test-support/databases';
import { featureContextInput } from '../../../../test-support/dependencies';
import { createProviderStores, registerUser } from '../../db';
import { ciba } from './feature';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from './store';

describe('ciba', () => {
  describe('context', () => {
    it('should add the stores of the authentication requests and of the logins of the approval screen', async () => {
      const context = ciba.context(await featureContextInput());

      expect(context.cibaAuthenticationRequestStore).toBe(cibaAuthenticationRequestStore);
      expect(context.cibaLoginTransactionStore).toBe(cibaLoginTransactionStore);
    });

    // CIBA Core 1.0 §7.1: login_hint names the End-User the request is for (resolveCibaUser() of user.ts).
    it('should resolve a login_hint to the subject of the user of that username in the user store of the dependencies', async () => {
      const db = createMapKvDatabase();
      await registerUser(db, { sub: 'ciba-feature-alice', email: 'alice@example.com', password: 'secret' });

      const { cibaUserResolver } = ciba.context(await featureContextInput({ userStore: createProviderStores(db).userStore }));

      expect(await cibaUserResolver('ciba-feature-alice')).toEqual({ subject: 'ciba-feature-alice' });
      expect(await cibaUserResolver('ciba-feature-nobody')).toBeNull();
    });
  });
});
