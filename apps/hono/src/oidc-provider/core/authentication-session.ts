export interface AuthenticationSessionInfo {
  subject: string;
  authTime: number;
}

export interface AuthenticationSessionResolver {
  findSession(sessionId: string): Promise<AuthenticationSessionInfo | null>;
}
