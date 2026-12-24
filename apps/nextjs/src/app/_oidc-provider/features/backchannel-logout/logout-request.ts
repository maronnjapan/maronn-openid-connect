export function buildLogoutRequestBody(logoutToken: string): string {
  return new URLSearchParams({ logout_token: logoutToken }).toString();
}

export function isSuccessfulLogoutResponse(status: number): boolean {
  return status === 200 || status === 204;
}
