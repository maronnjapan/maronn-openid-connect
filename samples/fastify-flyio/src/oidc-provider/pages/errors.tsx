/** @jsxImportSource hono/jsx */
import type { ProviderResponse } from '../http.js';
import { renderView, type ErrorPageParams, type Views } from '../views.js';

export function renderErrorPage(views: Views, params: ErrorPageParams): Promise<ProviderResponse> {
  return renderView(<views.errorPage {...params} />, { status: params.statusCode });
}

export function renderAuthorizationErrorPage(
  views: Views,
  params: { error: string; errorDescription?: string },
): Promise<ProviderResponse> {
  return renderErrorPage(views, {
    error: params.error,
    errorDescription: params.errorDescription,
    statusCode: 400,
  });
}
