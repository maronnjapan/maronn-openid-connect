import type { Metadata } from 'next';
import { ErrorView } from '../_oidc-provider/error-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Error',
  robots: { index: false },
};

interface OidcErrorPageProps {
  searchParams: Promise<{ error?: string; error_description?: string }>;
}

export default async function OidcErrorPage({ searchParams }: OidcErrorPageProps) {
  const { error, error_description: errorDescription } = await searchParams;

  return <ErrorView error={error ?? 'invalid_request'} description={errorDescription} />;
}
