import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { rejectCrossOriginFormPost, type FormPostOriginInput } from './reject-cross-origin-post.js';

const CROSS_ORIGIN_ERROR = {
  kind: 'error',
  code: 'cross_origin_request',
  error: 'This form can only be submitted from the authorization server itself.',
  statusCode: 403,
};

/** The step on the dependencies of a provider whose issuer is https://op.example.com. */
async function rejectWith(input: Partial<FormPostOriginInput>) {
  const { deps } = await providerDependencies();
  return rejectCrossOriginFormPost(deps, { origin: null, secFetchSite: null, ...input });
}

describe('rejectCrossOriginFormPost', () => {
  it('should accept a decision posted from the OP itself', async () => {
    expect(await rejectWith({ secFetchSite: 'same-origin' })).toBeUndefined();
  });

  it('should refuse a decision posted from another site with cross_origin_request and 403', async () => {
    expect(await rejectWith({ secFetchSite: 'cross-site' })).toEqual(CROSS_ORIGIN_ERROR);
  });

  it('should compare Origin with config.issuer when Sec-Fetch-Site is absent', async () => {
    expect(await rejectWith({ origin: 'https://op.example.com' })).toBeUndefined();
    expect(await rejectWith({ origin: 'https://evil.example.com' })).toEqual(CROSS_ORIGIN_ERROR);
  });

  it('should accept a POST that carries neither header', async () => {
    expect(await rejectWith({})).toBeUndefined();
  });
});
