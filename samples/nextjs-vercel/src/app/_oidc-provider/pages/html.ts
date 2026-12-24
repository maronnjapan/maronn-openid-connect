import type { ProviderResponse } from '../http';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function htmlResponse(
  html: string,
  init: { status?: number; cookies?: readonly string[]; headers?: Readonly<Record<string, string>> } = {},
): ProviderResponse {
  return {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store', ...init.headers },
    cookies: init.cookies ?? [],
    body: html,
  };
}

export function errorPage(error: string, statusCode: number, errorDescription?: string): ProviderResponse {
  const descriptionHtml = errorDescription ? `  <p>${escapeHtml(errorDescription)}</p>\n` : '';
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Error</title></head>
<body>
  <h1>Error</h1>
  <p>${escapeHtml(error)}</p>
${descriptionHtml}</body>
</html>`,
    { status: statusCode },
  );
}

export function formPostPage(action: string, fields: Readonly<Record<string, string>>): ProviderResponse {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `    <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}"/>\n`)
    .join('');
  return htmlResponse(
    `<!DOCTYPE html>
<html>
<head><title>Submit This Form</title></head>
<body>
  <form method="post" action="${escapeHtml(action)}">
${inputs}    <noscript><button type="submit">Continue</button></noscript>
  </form>
  <script>document.forms[0].submit();</script>
</body>
</html>`,
    { headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' } },
  );
}
