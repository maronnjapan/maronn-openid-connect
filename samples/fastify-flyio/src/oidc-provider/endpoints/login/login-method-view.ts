import type { ViewResult, Views } from '../../views.js';

export interface LoginMethodView<TDisplay = unknown> {
  readonly id: string;
  render(views: Views, display: TDisplay): ViewResult;
}
