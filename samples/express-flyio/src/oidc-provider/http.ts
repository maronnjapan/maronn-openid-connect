import type { ProviderEdge } from './edge.js';
import type { SessionRequestInput } from './session.js';

export interface ProviderRequest {
  method: string;
  query: string;
  headers: Readonly<Record<string, string | undefined>>;
  readBody: () => Promise<string>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  env?: any;
}

export interface ProviderResponse {
  status: number;
  headers: Readonly<Record<string, string>>;
  cookies: readonly string[];
  body: string | null;
}

export async function formOf(request: ProviderRequest): Promise<URLSearchParams> {
  const [mediaType = ''] = (request.headers['content-type'] ?? '').split(';');
  if (mediaType.trim().toLowerCase() !== 'application/x-www-form-urlencoded') return new URLSearchParams();
  return new URLSearchParams(await request.readBody().catch(() => ''));
}

export function formFieldOf(form: URLSearchParams, name: string): string {
  return form.getAll(name).at(-1) ?? '';
}

export function sessionRequestInputOf(request: ProviderRequest, edge: ProviderEdge): SessionRequestInput {
  return { ...edge.customSessionRequestInputOf(request), cookie: request.headers.cookie ?? null };
}
