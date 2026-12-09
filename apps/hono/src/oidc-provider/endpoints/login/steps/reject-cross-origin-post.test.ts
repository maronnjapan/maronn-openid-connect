import { describe, expect, it } from 'vitest';
import { createProviderConfig } from '../../../config.js';
import type { FormPostOrigin } from '../../../cookies.js';
import { rejectCrossOriginFormPost } from './reject-cross-origin-post.js';

const CROSS_ORIGIN_ERROR = {
  kind: 'error',
  error: 'This form can only be submitted from the authorization server itself.',
  statusCode: 403,
};

const deps = { config: createProviderConfig({ issuer: 'https://op.example.com' }) };

/** The Origin and Sec-Fetch-Site of a form POST; a header the POST does not carry is null. */
function postFrom(headers: Partial<FormPostOrigin>): FormPostOrigin {
  return { origin: null, secFetchSite: null, ...headers };
}

describe('rejectCrossOriginFormPost', () => {
  it('should accept a form posted from the OP itself', () => {
    expect(rejectCrossOriginFormPost(deps, postFrom({ secFetchSite: 'same-origin' }))).toBeUndefined();
  });

  it('should refuse a form posted from a sibling subdomain with 403', () => {
    expect(rejectCrossOriginFormPost(deps, postFrom({ secFetchSite: 'same-site' }))).toEqual(CROSS_ORIGIN_ERROR);
  });

  it('should compare Origin with config.issuer when Sec-Fetch-Site is absent', () => {
    expect(rejectCrossOriginFormPost(deps, postFrom({ origin: 'https://op.example.com' }))).toBeUndefined();
    expect(rejectCrossOriginFormPost(deps, postFrom({ origin: 'https://evil.example.com' }))).toEqual(
      CROSS_ORIGIN_ERROR,
    );
  });

  it('should accept a POST that carries neither header', () => {
    expect(rejectCrossOriginFormPost(deps, postFrom({}))).toBeUndefined();
  });
});
