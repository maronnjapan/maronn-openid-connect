import type { ReactNode } from 'react';
import type { ClientDisplay } from './client-display';

export function clientDisplayName(client: ClientDisplay): string {
  return client.name ?? client.clientId;
}

export function ClientSummary({ client, children }: { client: ClientDisplay; children?: ReactNode }) {
  const links = [
    { href: client.clientUri, label: 'Home page' },
    { href: client.policyUri, label: 'Privacy policy' },
    { href: client.tosUri, label: 'Terms of service' },
  ].filter((link): link is { href: string; label: string } => link.href !== undefined);
  return (
    <section className="client">
      {client.logoUri === undefined ? null : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={client.logoUri} alt={`${clientDisplayName(client)} logo`} width={64} height={64} />
      )}
      <p>{children}</p>
      {links.length === 0 ? null : (
        <p>
          {links.map((link) => (
            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}
            </a>
          ))}
        </p>
      )}
    </section>
  );
}
