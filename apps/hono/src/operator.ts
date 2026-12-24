import type { JwkSet } from './oidc-provider/core/index.js';
import { Hono } from 'hono';
import type { Database } from './oidc-provider/db/index.js';

export function presentsOperatorToken(authorization: string | undefined, token: string): boolean {
  return authorization === `Bearer ${token}`;
}

type Jwk = JwkSet['keys'][number];

export function addClientKey(db: Database, clientId: string, purpose: string, key: Jwk): boolean {
  const registration = db.clients.get(clientId);
  if (!registration) return false;
  const keys = registration.keys?.[purpose]?.keys ?? [];
  db.clients.set(clientId, {
    ...registration,
    keys: { ...registration.keys, [purpose]: { keys: [...keys, key] } },
  });
  return true;
}

export function removeClientKey(db: Database, clientId: string, purpose: string, kid: string): boolean {
  const registration = db.clients.get(clientId);
  if (!registration) return false;
  const keys = (registration.keys?.[purpose]?.keys ?? []).filter((key) => key.kid !== kid);
  db.clients.set(clientId, {
    ...registration,
    keys: { ...registration.keys, [purpose]: { keys } },
  });
  return true;
}

export function clearClientKeys(db: Database, clientId: string): boolean {
  const registration = db.clients.get(clientId);
  if (!registration) return false;
  const { keys: _keys, ...client } = registration;
  db.clients.set(clientId, client);
  return true;
}

export function createOperatorApp(
  db: Database,
  token: string,
  rotateSigningKey: () => Promise<{ kid: string; kids: string[] }>,
): Hono {
  const operator = new Hono();
  operator.use('*', async (c, next) => {
    if (!presentsOperatorToken(c.req.header('Authorization'), token)) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    await next();
  });
  operator.post('/clients/:clientId/keys/:purpose', async (c) => {
    const key = (await c.req.json()) as Jwk;
    const found = addClientKey(db, c.req.param('clientId'), c.req.param('purpose'), key);
    return found ? c.body(null, 204) : c.json({ error: 'not_found' }, 404);
  });
  operator.delete('/clients/:clientId/keys/:purpose/:kid', (c) => {
    const found = removeClientKey(db, c.req.param('clientId'), c.req.param('purpose'), c.req.param('kid'));
    return found ? c.body(null, 204) : c.json({ error: 'not_found' }, 404);
  });
  operator.delete('/clients/:clientId/keys', (c) => {
    const found = clearClientKeys(db, c.req.param('clientId'));
    return found ? c.body(null, 204) : c.json({ error: 'not_found' }, 404);
  });
  operator.post('/signing-keys/rotate', async (c) => c.json(await rotateSigningKey()));
  return operator;
}
