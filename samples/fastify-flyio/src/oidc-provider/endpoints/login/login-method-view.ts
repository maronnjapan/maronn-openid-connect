import type { ViewResult, Views } from '../../views.js';

export interface LoginMethodViewInput {
  loginMethod: string;
  transactionId: string;
  csrfToken: string;
}

export interface LoginMethodView<TDisplay = unknown> {
  readonly id: string;
  render(views: Views, display: TDisplay, input: LoginMethodViewInput): ViewResult;
}

export function loginMethodViewOf(views: readonly LoginMethodView[], id: string): LoginMethodView {
  const view = views.find((candidate) => candidate.id === id);
  if (view === undefined) {
    throw new Error(`The login method "${id}" has no view. Add one to the loginMethodViews option.`);
  }
  return view;
}
