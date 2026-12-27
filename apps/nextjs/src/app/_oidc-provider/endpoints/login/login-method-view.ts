import type { ReactNode } from 'react';
import type { PageInput } from '../../pages/react-page';

export interface LoginMethodViewInput extends Pick<PageInput, 'Script'> {
  loginMethod: string;
  transactionId: string;
  csrfToken: string;
}

export interface LoginMethodView<TDisplay = unknown> {
  readonly id: string;
  render(display: TDisplay, input: LoginMethodViewInput): ReactNode;
}

export function loginMethodViewOf(views: readonly LoginMethodView[], id: string): LoginMethodView {
  const view = views.find((candidate) => candidate.id === id);
  if (view === undefined) {
    throw new Error(`The login method "${id}" has no view. Add one to the loginMethodViews option.`);
  }
  return view;
}
