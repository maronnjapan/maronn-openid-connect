import type { ReactNode } from 'react';
import type { PageInput } from '../../pages/react-page';

export interface LoginMethodView<TDisplay = unknown> {
  readonly id: string;
  render(display: TDisplay, page: Pick<PageInput, 'Script'>): ReactNode;
}
