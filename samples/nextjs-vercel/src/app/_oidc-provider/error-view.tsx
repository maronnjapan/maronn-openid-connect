import type { ReactNode } from 'react';

interface ErrorViewProps {
  error: string;
  description?: string;
  children?: ReactNode;
}

export function ErrorView({ error, description, children }: ErrorViewProps) {
  return (
    <main>
      <h1>Error</h1>
      <p>{error}</p>
      {description ? <p>{description}</p> : null}
      {children}
    </main>
  );
}
