import { describe, expect, it } from 'vitest';
import { prepareDeviceUserCodeForm } from './prepare-user-code-form.js';

describe('prepareDeviceUserCodeForm', () => {
  // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field, so an unknown code reads the same as a known one.
  it('should open the code entry form with the code of the query, whatever the code is', () => {
    expect(prepareDeviceUserCodeForm('ZZZZ-ZZZZ')).toEqual({ kind: 'code_entry', userCode: 'ZZZZ-ZZZZ' });
  });

  it('should open the code entry form empty without a code', () => {
    expect(prepareDeviceUserCodeForm('')).toEqual({ kind: 'code_entry', userCode: '' });
  });
});
