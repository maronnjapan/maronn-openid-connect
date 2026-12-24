'use client';

import { ErrorView } from '../_oidc-provider/error-view';

export default function ConsentError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <ErrorView error="server_error" description={error.digest ? 'Reference: ' + error.digest : undefined}>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
    </ErrorView>
  );
}
