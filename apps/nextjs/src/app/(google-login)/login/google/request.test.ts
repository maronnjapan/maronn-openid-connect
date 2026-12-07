import { describe, expect, it } from 'vitest';
import { googleCallbackSubmissionOf } from './request';

/** A form with the fields given, in order; a field given twice is added twice. */
function formOf(fields: [string, string | File][]): FormData {
  const form = new FormData();
  for (const [name, value] of fields) form.append(name, value);
  return form;
}

describe('googleCallbackSubmissionOf', () => {
  it('should take the ID token and the double-submitted CSRF token out of the form', () => {
    const form = formOf([['credential', 'google-id-token'], ['g_csrf_token', 'g-csrf-1']]);

    expect(googleCallbackSubmissionOf(form)).toEqual({ credential: 'google-id-token', csrfToken: 'g-csrf-1' });
  });

  it('should leave out a field the form does not have', () => {
    expect(googleCallbackSubmissionOf(formOf([]))).toEqual({ credential: undefined, csrfToken: undefined });
  });

  it('should leave out a field that is not text, such as a file part', () => {
    const form = formOf([['credential', new File(['google-id-token'], 'credential.txt')], ['g_csrf_token', 'g-csrf-1']]);

    expect(googleCallbackSubmissionOf(form)).toEqual({ credential: undefined, csrfToken: 'g-csrf-1' });
  });

  it('should take the first value of a field the form repeats', () => {
    const form = formOf([
      ['credential', 'google-id-token'],
      ['credential', 'second-token'],
      ['g_csrf_token', 'g-csrf-1'],
      ['g_csrf_token', 'second-csrf'],
    ]);

    expect(googleCallbackSubmissionOf(form)).toEqual({ credential: 'google-id-token', csrfToken: 'g-csrf-1' });
  });
});
