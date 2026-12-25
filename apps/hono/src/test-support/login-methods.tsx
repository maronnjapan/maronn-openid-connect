/** @jsxImportSource hono/jsx */
/**
 * Login methods for the tests of the login step, written the way an OP writes
 * them for the loginMethods and loginMethodViews options:
 *
 * - totpLogin(): the code of an authenticator app (RFC 6238), for an End-User
 *   another method has already identified.
 * - passkeyLogin(): a passkey (Web Authentication §7.2), with or without an
 *   End-User identified before. createAuthenticator() signs for the browser.
 * - emailCodeLogin(): a code sent by email, which takes two submissions.
 */
import { createHash, createHmac, createSign, createVerify, generateKeyPairSync, randomInt, type KeyObject } from 'node:crypto';
import type { LoginMethod } from '../oidc-provider/endpoints/login/login-method.js';
import { LoginMethodForm } from '../oidc-provider/endpoints/login/login-method-form.js';
import type { LoginMethodView } from '../oidc-provider/endpoints/login/login-method-view.js';

const TOTP_STEP_SECONDS = 30;

/** The time step of RFC 6238 §4.2 the clock is in. */
function currentTimeStep(): number {
  return Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
}

/** The six-digit code of RFC 6238 for a shared secret and a time step (by default the current one). */
export function totpCode(secret: string, timeStep = currentTimeStep()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(timeStep));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest.readUInt8(19) & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** TOTP for the users with a shared secret, by subject. */
export function totpLogin(secrets: Readonly<Record<string, string>>): LoginMethod<Record<string, never>> {
  const usedTimeSteps = new Map<string, number>();
  return {
    id: 'totp',
    async describe(_deps, { subject }) {
      return subject !== undefined && secrets[subject] !== undefined ? {} : undefined;
    },
    async authenticate(_deps, { subject = '', form }) {
      const secret = secrets[subject];
      if (secret === undefined) return { kind: 'failed' };
      const accepted = [currentTimeStep(), currentTimeStep() - 1].find((step) => totpCode(secret, step) === form['code']);
      // RFC 6238 §5.2: a code is accepted once.
      if (accepted === undefined || accepted <= (usedTimeSteps.get(subject) ?? 0)) return { kind: 'failed' };
      usedTimeSteps.set(subject, accepted);
      return { kind: 'authenticated', subject, amr: ['otp'] };
    },
  };
}

export const totpLoginView: LoginMethodView = {
  id: 'totp',
  render: (_views, _display, input) => (
    <LoginMethodForm {...input}>
      <label for="code">Code:</label>
      <input type="text" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required />
      <button type="submit">Verify</button>
    </LoginMethodForm>
  ),
};

/** The assertion a browser posts as JSON after navigator.credentials.get(). */
interface PasskeyAssertion {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export interface Passkey {
  credentialId: string;
  subject: string;
  publicKey: KeyObject;
}

function sha256Of(value: string | Buffer): Buffer {
  return createHash('sha256').update(value).digest();
}

/** An authenticator that holds one passkey of the subject for the provider at the issuer. */
export function createAuthenticator(subject: string, issuer: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const passkey: Passkey = { credentialId: `credential-of-${subject}`, subject, publicKey };
  return {
    passkey,
    /** The value the login page posts as `credential` for a challenge. */
    sign(challenge: string, origin = new URL(issuer).origin): string {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin }));
      // Web Authentication §6.1: rpIdHash, flags (UP and UV) and signCount.
      const authenticatorData = Buffer.concat([sha256Of(new URL(issuer).hostname), Buffer.from([0x05, 0, 0, 0, 1])]);
      const signature = createSign('SHA256')
        .update(Buffer.concat([authenticatorData, sha256Of(clientDataJSON)]))
        .sign(privateKey);
      return JSON.stringify({
        credentialId: passkey.credentialId,
        clientDataJSON: clientDataJSON.toString('base64url'),
        authenticatorData: authenticatorData.toString('base64url'),
        signature: signature.toString('base64url'),
      } satisfies PasskeyAssertion);
    },
  };
}

/** The passkeys registered with the provider. */
export function passkeyLogin(passkeys: readonly Passkey[]): LoginMethod<{ challenge: string; rpId: string }> {
  return {
    id: 'passkey',
    async describe({ config }, { challenge }) {
      return { challenge, rpId: new URL(config.issuer).hostname };
    },
    async authenticate({ config }, { challenge, form }) {
      const assertion = JSON.parse(form['credential'] ?? '{}') as Partial<PasskeyAssertion>;
      const passkey = passkeys.find(({ credentialId }) => credentialId === assertion.credentialId);
      if (passkey === undefined) return { kind: 'failed' };
      const issuer = new URL(config.issuer);
      const clientDataJSON = Buffer.from(assertion.clientDataJSON ?? '', 'base64url');
      const authenticatorData = Buffer.from(assertion.authenticatorData ?? '', 'base64url');
      const clientData = JSON.parse(clientDataJSON.toString()) as { type: string; challenge: string; origin: string };
      const isVerified =
        clientData.type === 'webauthn.get' &&
        clientData.challenge === challenge &&
        clientData.origin === issuer.origin &&
        authenticatorData.subarray(0, 32).equals(sha256Of(issuer.hostname)) &&
        ((authenticatorData[32] ?? 0) & 0x05) === 0x05 &&
        createVerify('SHA256')
          .update(Buffer.concat([authenticatorData, sha256Of(clientDataJSON)]))
          .verify(passkey.publicKey, Buffer.from(assertion.signature ?? '', 'base64url'));
      return isVerified ? { kind: 'authenticated', subject: passkey.subject, amr: ['swk', 'user'] } : { kind: 'failed' };
    },
  };
}

export const passkeyLoginView: LoginMethodView<{ challenge: string; rpId: string }> = {
  id: 'passkey',
  render: (_views, { challenge, rpId }, input) => (
    <LoginMethodForm {...input}>
      <input type="hidden" name="credential" data-challenge={challenge} data-rp-id={rpId} />
      <button type="submit">Sign in with a passkey</button>
    </LoginMethodForm>
  ),
};

/** A login code sent to the address of the user, by address. sent records what was mailed. */
export function emailCodeLogin(
  subjects: Readonly<Record<string, string>>,
  sent: Array<{ email: string; code: string }>,
): LoginMethod<{ sentTo: string | undefined }, { email: string; codeHash: string }> {
  return {
    id: 'email-code',
    async describe(_deps, { state }) {
      return { sentTo: state?.email };
    },
    async authenticate(_deps, { state, form }) {
      const email = form['email'];
      if (email !== undefined) {
        const code = String(randomInt(1_000_000)).padStart(6, '0');
        if (subjects[email] !== undefined) sent.push({ email, code });
        return { kind: 'continue', state: { email, codeHash: sha256Of(code).toString('base64url') } };
      }
      const subject = state && subjects[state.email];
      const isSentCode = state?.codeHash === sha256Of(form['code'] ?? '').toString('base64url');
      return subject !== undefined && isSentCode ? { kind: 'authenticated', subject, amr: ['otp'] } : { kind: 'failed' };
    },
  };
}

export const emailCodeLoginView: LoginMethodView<{ sentTo: string | undefined }> = {
  id: 'email-code',
  render: (_views, { sentTo }, input) => (
    <LoginMethodForm {...input}>
      {sentTo === undefined ? <input type="email" name="email" required /> : <input type="text" name="code" required />}
      <button type="submit">{sentTo === undefined ? 'Send a code' : 'Verify the code'}</button>
    </LoginMethodForm>
  ),
};
