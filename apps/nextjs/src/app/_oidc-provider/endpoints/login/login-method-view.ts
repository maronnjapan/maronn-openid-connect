/**
 * How the login page shows a login method a feature adds (the
 * loginMethodViews hook of features/feature.ts).
 *
 * LoginMethod.describe() (login-method.ts) returns plain values, so the login
 * steps run without a view. This is the other half, on the page's side: it
 * turns those values into what the page places below the password form.
 */
import type { ReactNode } from 'react';
import type { PageInput } from '../../pages/react-page';

export interface LoginMethodView<TDisplay = unknown> {
  /** The id of the LoginMethod whose values it renders. */
  readonly id: string;
  /**
   * Render the values LoginMethod.describe() returned. `Script` loads a
   * script the view needs (pages/react-page.tsx).
   */
  render(display: TDisplay, page: Pick<PageInput, 'Script'>): ReactNode;
}
