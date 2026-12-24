import { ErrorView } from '../_oidc-provider/error-view';

export default function ConsentNotFound() {
  return (
    <ErrorView
      error="transaction_not_found"
      description="This sign-in request was not found or has expired. Start again from the application."
    />
  );
}
