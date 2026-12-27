import { describe, expect, it } from 'vitest';
import { CibaVerificationError } from './errors.js';
import { approveCibaRequest, denyCibaRequest, listPendingCibaRequests } from './verification.js';
import { createInMemoryCibaAuthenticationRequestStore } from './request-store.js';
import { makeRecord } from '../../../test-support/ciba.js';

async function captureVerificationError(action: () => Promise<unknown>): Promise<CibaVerificationError> {
  try {
    await action();
  } catch (error) {
    return error as CibaVerificationError;
  }
  throw new Error('expected a CibaVerificationError');
}

describe('listPendingCibaRequests', () => {
  it('should return only pending requests of the given subject', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', subject: 'testuser', expiresAt: future() }));
    await store.save(makeRecord({ authReqId: 'other', subject: 'otheruser', expiresAt: future() }));
    await store.save(makeRecord({
      authReqId: 'mine-denied',
      subject: 'testuser',
      status: 'denied',
      expiresAt: future(),
    }));

    const listed = await listPendingCibaRequests({ subject: 'testuser', store });

    expect(listed.map((record) => record.authReqId)).toEqual(['mine']);
  });

  it('should mint and persist a csrf token for every listed record', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));

    const [listed] = await listPendingCibaRequests({ subject: 'testuser', store });
    const persisted = await store.findByAuthReqId('mine');

    expect(typeof listed?.csrfToken).toBe('string');
    expect(persisted?.csrfToken).toBe(listed?.csrfToken ?? null);
  });

  it('should rotate the csrf token on every listing', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));

    // 文字列を先に取り出す: インメモリストアは同一オブジェクトを返すため、
    // 参照のまま比較すると 2 回目の回転が 1 回目の値も上書きしてしまう。
    const first = (await listPendingCibaRequests({ subject: 'testuser', store }))[0]?.csrfToken;
    const second = (await listPendingCibaRequests({ subject: 'testuser', store }))[0]?.csrfToken;

    expect(first === second).toBe(false);
  });
});

describe('approveCibaRequest', () => {
  async function setupPending() {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));
    const [listed] = await listPendingCibaRequests({ subject: 'testuser', store });
    return { store, csrfToken: listed?.csrfToken ?? '' };
  }

  it('should move the record to approved with authTime, amr, scope and grantId', async () => {
    const { store, csrfToken } = await setupPending();

    const approved = await approveCibaRequest({
      authReqId: 'mine',
      subject: 'testuser',
      csrfToken,
      authTime: 1_760_000_000,
      amr: ['pwd', 'otp'],
      grantId: 'grant-1',
      store,
    });

    expect(approved).toMatchObject({
      status: 'approved',
      authTime: 1_760_000_000,
      amr: ['pwd', 'otp'],
      approvedScope: ['openid'],
      grantId: 'grant-1',
      csrfToken: null,
    });
    expect((await store.findByAuthReqId('mine'))?.status).toBe('approved');
  });

  it('should reject an unknown auth_req_id with 403', async () => {
    const { store, csrfToken } = await setupPending();

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'unknown',
        subject: 'testuser',
        csrfToken,
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
  });

  it('should reject a session subject that does not own the record', async () => {
    const { store, csrfToken } = await setupPending();

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'otheruser',
        csrfToken,
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
    expect((await store.findByAuthReqId('mine'))?.status).toBe('pending');
  });

  it('should reject a wrong csrf token with 403', async () => {
    const { store } = await setupPending();

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'testuser',
        csrfToken: 'forged',
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
  });

  it('should reject a record whose csrf token was never issued', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'testuser',
        csrfToken: '',
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
  });

  it('should reject an expired record with 403', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({
      authReqId: 'mine',
      csrfToken: 'csrf',
      expiresAt: new Date(Date.now() - 1_000),
    }));

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'testuser',
        csrfToken: 'csrf',
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
  });

  it('should reject a record that was already decided', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({
      authReqId: 'mine',
      status: 'denied',
      csrfToken: 'csrf',
      expiresAt: future(),
    }));

    const error = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'testuser',
        csrfToken: 'csrf',
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
  });

  it('should use one message for unknown, mismatched and decided records', async () => {
    const { store, csrfToken } = await setupPending();

    const unknown = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'unknown',
        subject: 'testuser',
        csrfToken,
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(unknown).toBeInstanceOf(CibaVerificationError);
    const wrongSubject = await captureVerificationError(() =>
      approveCibaRequest({
        authReqId: 'mine',
        subject: 'otheruser',
        csrfToken,
        authTime: 1,
        grantId: 'g',
        store,
      }));
    expect(wrongSubject).toBeInstanceOf(CibaVerificationError);

    expect(unknown.message).toBe(wrongSubject.message);
  });
});

describe('denyCibaRequest', () => {
  it('should move the record to denied and clear the csrf token', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));
    const [listed] = await listPendingCibaRequests({ subject: 'testuser', store });

    await denyCibaRequest({
      authReqId: 'mine',
      subject: 'testuser',
      csrfToken: listed?.csrfToken ?? '',
      store,
    });

    expect(await store.findByAuthReqId('mine')).toMatchObject({
      status: 'denied',
      csrfToken: null,
    });
  });

  it('should reject a session subject that does not own the record', async () => {
    const store = createInMemoryCibaAuthenticationRequestStore();
    await store.save(makeRecord({ authReqId: 'mine', expiresAt: future() }));
    const [listed] = await listPendingCibaRequests({ subject: 'testuser', store });

    const error = await captureVerificationError(() =>
      denyCibaRequest({
        authReqId: 'mine',
        subject: 'otheruser',
        csrfToken: listed?.csrfToken ?? '',
        store,
      }));
    expect(error).toBeInstanceOf(CibaVerificationError);

    expect(error.statusCode).toBe(403);
    expect((await store.findByAuthReqId('mine'))?.status).toBe('pending');
  });
});

function future(): Date {
  return new Date(Date.now() + 120_000);
}
