/**
 * A way to sign in that a feature adds to the login page, next to the
 * password form (the loginMethods hook of features/feature.ts).
 *
 * The describe-login-screen step asks every method what it shows for the
 * transaction of the page (describe): the values its view needs, or nothing
 * while the method is not configured. The edge renders each description
 * with the view of the method (the render of features/feature.ts) and places
 * it below the form. The method serves the rest of its sign-in itself, on a
 * route of its own feature.
 */
import type { AuthTransaction } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from '../../dependencies.js';

/** The transaction of the login page, which a login method describes itself for. */
export interface LoginMethodInput {
  transactionId: string;
  transaction: AuthTransaction;
}

export interface LoginMethod<TView = unknown> {
  /** A name for the method, such as 'google'. */
  readonly id: string;
  /**
   * The values the view of the method shows for this transaction; undefined
   * to show nothing (the method is not configured). The method reads the
   * dependencies of its own feature (features/<id>/dependencies.ts).
   */
  describe(deps: ProviderDependencies, input: LoginMethodInput): Promise<TView | undefined>;
}

/** What the login page shows for one login method: the id of the method and the values its view renders. */
export interface LoginMethodDescription {
  readonly id: string;
  readonly view: unknown;
}
