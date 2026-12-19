import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assertChangesetCoversChangedPackages,
  findChangedPublishablePackages,
  isReleaseRelevantPath,
  readDiffPaths,
  selectExtractedSources,
  selectPublishablePackages,
} from './verify-changeset-coverage.mjs';

const PACKAGES = [
  { name: '@maronn-openid-connect/cli', directory: 'packages/cli' },
  { name: '@maronn-openid-connect/core', directory: 'packages/core' },
];

describe('selectPublishablePackages', () => {
  it('should keep packages that are not private', () => {
    assert.deepEqual(
      selectPublishablePackages([
        { directory: 'packages/cli', manifest: { name: '@maronn-openid-connect/cli' } },
        { directory: 'packages/core', manifest: { name: '@maronn-openid-connect/core' } },
      ]),
      PACKAGES,
    );
  });

  it('should drop packages marked private', () => {
    assert.deepEqual(
      selectPublishablePackages([
        { directory: 'packages/cli', manifest: { name: '@maronn-openid-connect/cli' } },
        { directory: 'docs/library-document', manifest: { name: '@maronn-openid-connect/docs', private: true } },
      ]),
      [{ name: '@maronn-openid-connect/cli', directory: 'packages/cli' }],
    );
  });

  it('should drop packages without a name', () => {
    assert.deepEqual(selectPublishablePackages([{ directory: 'packages/cli', manifest: {} }]), []);
  });
});

// packages/cli の生成コードは apps/hono から抽出される（extract.json）ので、
// 抽出元の変更も packages/cli の出荷物の変更として扱う
describe('selectExtractedSources', () => {
  it('should map every included directory of extract.json to the package that extracts it', () => {
    assert.deepEqual(
      selectExtractedSources([
        {
          name: '@maronn-openid-connect/cli',
          directory: 'packages/cli',
          extract: { sources: { hono: { directory: '../../apps/hono/src', include: ['oidc-provider', 'web'] } } },
        },
      ]),
      [
        { name: '@maronn-openid-connect/cli', directory: 'apps/hono/src/oidc-provider' },
        { name: '@maronn-openid-connect/cli', directory: 'apps/hono/src/web' },
      ],
    );
  });

  // core は npm に出さず、cli の生成コードに写すので、packages/core/src の変更は cli の出荷物の変更になる
  it('should map the directory of a library the generated code holds to the package that extracts it', () => {
    assert.deepEqual(
      selectExtractedSources([
        {
          name: '@maronn-openid-connect/cli',
          directory: 'packages/cli',
          extract: {
            sources: {},
            libraries: {
              core: { package: '@maronn-openid-connect/core', directory: '../core/src', output: 'core' },
              experimental: { package: '@maronn-openid-connect/experimental', directory: '../experimental/src' },
            },
          },
        },
      ]),
      [{ name: '@maronn-openid-connect/cli', directory: 'packages/core/src' }],
    );
  });

  it('should hand a change to the sources of core to cli', () => {
    const owners = selectExtractedSources([
      {
        name: '@maronn-openid-connect/cli',
        directory: 'packages/cli',
        extract: { libraries: { core: { package: '@maronn-openid-connect/core', directory: '../core/src', output: 'core' } } },
      },
    ]);
    assert.deepEqual(
      findChangedPublishablePackages(['packages/core/src/token-request.ts', 'packages/core/src/token-request.test.ts'], owners),
      ['@maronn-openid-connect/cli'],
    );
  });

  it('should map nothing for a package without extract.json', () => {
    assert.deepEqual(
      selectExtractedSources([{ name: '@maronn-openid-connect/core', directory: 'packages/core', extract: undefined }]),
      [],
    );
  });
});

describe('isReleaseRelevantPath', () => {
  // 出荷物に入る変更は publish が必要なので、changeset を要求する
  it('should treat a source file as release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/src/features.ts'), true);
  });

  it('should treat package.json as release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/package.json'), true);
  });

  // README は package.json の files に含まれるため npm に出荷される
  it('should treat README.md as release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/README.md'), true);
  });

  // 出荷物に入らない変更は publish を伴わないので、changeset を要求しない
  it('should treat a file under __tests__ as not release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/src/__tests__/features.test.ts'), false);
  });

  it('should treat a colocated test file as not release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/src/features.test.ts'), false);
  });

  it('should treat CHANGELOG.md as not release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/CHANGELOG.md'), false);
  });

  it('should treat vitest.config.ts as not release relevant', () => {
    assert.equal(isReleaseRelevantPath('packages/cli/vitest.config.ts'), false);
  });
});

describe('findChangedPublishablePackages', () => {
  it('should return the package that owns the changed file', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['packages/cli/src/features.ts'], PACKAGES),
      ['@maronn-openid-connect/cli'],
    );
  });

  it('should return every changed package sorted by name', () => {
    assert.deepEqual(
      findChangedPublishablePackages(
        ['packages/core/src/index.ts', 'packages/cli/src/features.ts'],
        PACKAGES,
      ),
      ['@maronn-openid-connect/cli', '@maronn-openid-connect/core'],
    );
  });

  it('should report a package only once when several of its files change', () => {
    assert.deepEqual(
      findChangedPublishablePackages(
        ['packages/cli/src/features.ts', 'packages/cli/src/index.ts'],
        PACKAGES,
      ),
      ['@maronn-openid-connect/cli'],
    );
  });

  it('should ignore files outside any publishable package', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['samples/hono-cloudflare/src/index.ts', 'RELEASE.md'], PACKAGES),
      [],
    );
  });

  it('should ignore test-only changes inside a publishable package', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['packages/cli/src/__tests__/cli.test.ts'], PACKAGES),
      [],
    );
  });

  // 'packages/cli-extra' が 'packages/cli' の変更として誤判定されないこと
  it('should not match a package whose directory is a name prefix of another', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['packages/cli-extra/src/index.ts'], PACKAGES),
      [],
    );
  });
});

describe('findChangedPublishablePackages with extracted sources', () => {
  const SOURCES = [{ name: '@maronn-openid-connect/cli', directory: 'apps/hono/src/oidc-provider' }];

  it('should return the package that extracts the changed file', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['apps/hono/src/oidc-provider/app.ts'], [...PACKAGES, ...SOURCES]),
      ['@maronn-openid-connect/cli'],
    );
  });

  // apps/hono の server.ts や設定はアプリ自身のもので、生成コードには入らない
  it('should ignore a file of the app outside the extracted directories', () => {
    assert.deepEqual(findChangedPublishablePackages(['apps/hono/src/server.ts'], [...PACKAGES, ...SOURCES]), []);
  });

  it('should ignore a test file of the extracted directories', () => {
    assert.deepEqual(
      findChangedPublishablePackages(['apps/hono/src/oidc-provider/app.test.ts'], [...PACKAGES, ...SOURCES]),
      [],
    );
  });
});

describe('assertChangesetCoversChangedPackages', () => {
  it('should accept a pull request that changes no publishable package', () => {
    assert.doesNotThrow(() => {
      assertChangesetCoversChangedPackages({ changedPackages: [], addedChangesets: [] });
    });
  });

  it('should accept a changed package covered by an added changeset', () => {
    assert.doesNotThrow(() => {
      assertChangesetCoversChangedPackages({
        changedPackages: ['@maronn-openid-connect/cli'],
        addedChangesets: [{ file: 'brave-pugs-smile.md', bumps: { '@maronn-openid-connect/cli': 'minor' } }],
      });
    });
  });

  it('should accept every changed package covered across several added changesets', () => {
    assert.doesNotThrow(() => {
      assertChangesetCoversChangedPackages({
        changedPackages: ['@maronn-openid-connect/cli', '@maronn-openid-connect/core'],
        addedChangesets: [
          { file: 'a.md', bumps: { '@maronn-openid-connect/cli': 'minor' } },
          { file: 'b.md', bumps: { '@maronn-openid-connect/core': 'patch' } },
        ],
      });
    });
  });

  // `pnpm changeset --empty` を明示的なリリース不要の意思表示として扱う
  it('should accept an empty changeset as an explicit opt-out', () => {
    assert.doesNotThrow(() => {
      assertChangesetCoversChangedPackages({
        changedPackages: ['@maronn-openid-connect/cli'],
        addedChangesets: [{ file: 'empty.md', bumps: {} }],
      });
    });
  });

  it('should reject a changed package with no added changeset', () => {
    assert.throws(
      () => {
        assertChangesetCoversChangedPackages({
          changedPackages: ['@maronn-openid-connect/cli'],
          addedChangesets: [],
        });
      },
      { message: /@maronn-openid-connect\/cli/ },
    );
  });

  it('should reject when only some of the changed packages are covered', () => {
    assert.throws(
      () => {
        assertChangesetCoversChangedPackages({
          changedPackages: ['@maronn-openid-connect/cli', '@maronn-openid-connect/core'],
          addedChangesets: [{ file: 'a.md', bumps: { '@maronn-openid-connect/cli': 'minor' } }],
        });
      },
      { message: /@maronn-openid-connect\/core/ },
    );
  });

  // main に溜まっている既存 changeset では、この PR の変更は CHANGELOG に載らない
  it('should reject a changeset that covers a different package than the changed one', () => {
    assert.throws(
      () => {
        assertChangesetCoversChangedPackages({
          changedPackages: ['@maronn-openid-connect/cli'],
          addedChangesets: [{ file: 'a.md', bumps: { '@maronn-openid-connect/core': 'patch' } }],
        });
      },
      { message: /@maronn-openid-connect\/cli/ },
    );
  });

  it('should tell the author how to add the missing changeset', () => {
    assert.throws(
      () => {
        assertChangesetCoversChangedPackages({
          changedPackages: ['@maronn-openid-connect/cli'],
          addedChangesets: [],
        });
      },
      { message: /pnpm changeset/ },
    );
  });
});

describe('readDiffPaths', () => {
  it('should ask git for the NUL-separated names of the paths changed from the base to HEAD', () => {
    const calls = [];
    readDiffPaths({
      baseSha: 'abc123',
      diffFilter: 'd',
      git: (args) => {
        calls.push(args);
        return '';
      },
    });
    assert.deepEqual(calls, [['diff', '--name-only', '-z', '--diff-filter=d', 'abc123...HEAD', '--']]);
  });

  it('should narrow the diff to the pathspec it is given', () => {
    const calls = [];
    readDiffPaths({
      baseSha: 'abc123',
      diffFilter: 'A',
      pathspec: ['.changeset'],
      git: (args) => {
        calls.push(args);
        return '';
      },
    });
    assert.deepEqual(calls, [['diff', '--name-only', '-z', '--diff-filter=A', 'abc123...HEAD', '--', '.changeset']]);
  });

  it('should return every path of the output, also one with a space or a line break in its name', () => {
    assert.deepEqual(
      readDiffPaths({ baseSha: 'abc123', diffFilter: 'd', git: () => 'packages/cli/src/index.ts\0docs/a b.md\0docs/line\nbreak.md\0' }),
      ['packages/cli/src/index.ts', 'docs/a b.md', 'docs/line\nbreak.md'],
    );
  });

  it('should return no path when nothing changed', () => {
    assert.deepEqual(readDiffPaths({ baseSha: 'abc123', diffFilter: 'd', git: () => '' }), []);
  });

  it('should return a list far longer than one environment variable can hold', () => {
    const paths = Array.from({ length: 5000 }, (_, index) => `apps/nextjs/src/app/_oidc-provider/endpoints/file-${index}.ts`);
    assert.deepEqual(readDiffPaths({ baseSha: 'abc123', diffFilter: 'd', git: () => `${paths.join('\0')}\0` }), paths);
  });
});
