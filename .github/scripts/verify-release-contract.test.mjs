import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseWorkflow } from './verify-ci-gate.mjs';
import {
  assertChangesetsActionMatchesCli,
  assertDoesNotDependOnCore,
  assertExperimentalReleasesAreAlwaysPatch,
  assertNoCorePackage,
  assertNoPackageDependsOnCore,
  assertPrivatePackagesAreNotVersioned,
  collectStepOutputReferences,
  CORE_FREE_PACKAGES,
  findChangesetsActionStep,
  parseChangesetBumps,
  parseChangesetsActionMajor,
  parseChangesetsCliMajor,
} from './verify-release-contract.mjs';

describe('parseChangesetBumps', () => {
  it('should read every package bump from the frontmatter', () => {
    const content = [
      '---',
      '"@maronn-openid-connect/core": minor',
      '"@maronn-openid-connect/experimental": patch',
      '---',
      '',
      'some description',
      '',
    ].join('\n');

    assert.deepEqual(parseChangesetBumps(content), {
      '@maronn-openid-connect/core': 'minor',
      '@maronn-openid-connect/experimental': 'patch',
    });
  });

  it('should accept single quotes around the package name', () => {
    const content = ['---', "'@maronn-openid-connect/core': patch", '---', '', 'body', ''].join('\n');

    assert.deepEqual(parseChangesetBumps(content), { '@maronn-openid-connect/core': 'patch' });
  });

  it('should return an empty object for a file without frontmatter', () => {
    assert.deepEqual(parseChangesetBumps('# Changesets\n\nread me\n'), {});
  });

  it('should ignore bump-like lines that appear after the frontmatter', () => {
    const content = [
      '---',
      '"@maronn-openid-connect/core": patch',
      '---',
      '',
      '"@maronn-openid-connect/experimental": major は本文中の例示なので無視する',
      '',
    ].join('\n');

    assert.deepEqual(parseChangesetBumps(content), { '@maronn-openid-connect/core': 'patch' });
  });
});

describe('CORE_FREE_PACKAGES', () => {
  it('should list the packages published without core', () => {
    assert.deepEqual(CORE_FREE_PACKAGES, [
      { name: '@maronn-openid-connect/experimental', manifestPath: 'packages/experimental/package.json' },
      { name: '@maronn-openid-connect/google-login', manifestPath: 'packages/google-login/package.json' },
    ]);
  });
});

describe('assertDoesNotDependOnCore', () => {
  it('should accept a package without core in any dependency field', () => {
    assert.doesNotThrow(() => {
      assertDoesNotDependOnCore({
        name: '@maronn-openid-connect/google-login',
        dependencies: { 'google-auth-library': '^11.3.4' },
        devDependencies: { '@maronn-openid-connect/test-reach': 'workspace:*' },
      });
    });
  });

  it('should reject core declared as a peer dependency', () => {
    assert.throws(
      () =>
        assertDoesNotDependOnCore({
          name: '@maronn-openid-connect/experimental',
          peerDependencies: { '@maronn-openid-connect/core': '>=0.14.1 <1.0.0' },
        }),
      new Error(
        '@maronn-openid-connect/experimental は @maronn-openid-connect/core を peerDependencies に書いてはいけません。' +
          'このパッケージは core を使わずに npm へ出します。' +
          'core の関数が要るときは、experimental と同じく写しをパッケージの中に持ってください' +
          '（RELEASE.md「experimental と google-login は core に依存しない」）。',
      ),
    );
  });

  it('should name every field that declares core', () => {
    assert.throws(
      () =>
        assertDoesNotDependOnCore({
          name: '@maronn-openid-connect/google-login',
          dependencies: { '@maronn-openid-connect/core': '0.14.1' },
          devDependencies: { '@maronn-openid-connect/core': 'workspace:*' },
          optionalDependencies: { '@maronn-openid-connect/core': '0.14.1' },
        }),
      /を dependencies, devDependencies, optionalDependencies に書いてはいけません。/,
    );
  });

  it('should fall back to a placeholder when the manifest has no name', () => {
    assert.throws(
      () => assertDoesNotDependOnCore({ devDependencies: { '@maronn-openid-connect/core': 'workspace:*' } }),
      /^Error: \(name 未設定のパッケージ\) は @maronn-openid-connect\/core を devDependencies に書いてはいけません。/,
    );
  });
});

// core はパッケージにせず、apps/hono/src/oidc-provider/core のソースを CLI が生成するコードに写す
// （RELEASE.md「core は npm へ出さない」）
describe('assertNoCorePackage', () => {
  it('should accept a workspace without a package named core', () => {
    assert.doesNotThrow(() => {
      assertNoCorePackage([{ name: '@maronn-openid-connect/hono-app', private: true }, { name: '@maronn-openid-connect/cli' }]);
    });
  });

  it('should reject a package named core, private or not', () => {
    for (const manifest of [{ name: '@maronn-openid-connect/core' }, { name: '@maronn-openid-connect/core', private: true }]) {
      assert.throws(
        () => assertNoCorePackage([{ name: '@maronn-openid-connect/cli' }, manifest]),
        new Error(
          '@maronn-openid-connect/core という名前のパッケージを置いてはいけません。' +
            'core のソースは apps/hono/src/oidc-provider/core にあり、CLI が生成するコードに写します' +
            '（RELEASE.md「core は npm へ出さない」）。',
        ),
      );
    }
  });
});

describe('assertNoPackageDependsOnCore', () => {
  it('should accept packages without core in any dependency field', () => {
    assert.doesNotThrow(() => {
      assertNoPackageDependsOnCore([
        { name: '@maronn-openid-connect/cli', dependencies: { typescript: '^7.0.0' } },
        { name: '@maronn-openid-connect/hono-app', private: true },
      ]);
    });
  });

  // core はワークスペースのパッケージではないので、private のパッケージに書いても npm に残る古い core が入る
  it('should name every package, private ones too, and every field that names core', () => {
    assert.throws(
      () =>
        assertNoPackageDependsOnCore([
          { name: '@maronn-openid-connect/cli', dependencies: { '@maronn-openid-connect/core': '0.14.1' } },
          { name: '@maronn-openid-connect/live-op', private: true, devDependencies: { '@maronn-openid-connect/core': '^0.14.1' } },
          {
            name: '@maronn-openid-connect/google-login',
            peerDependencies: { '@maronn-openid-connect/core': '>=0.14.1 <1.0.0' },
            optionalDependencies: { '@maronn-openid-connect/core': '0.14.1' },
          },
        ]),
      new Error(
        '@maronn-openid-connect/core に依存しているパッケージがあります: ' +
          '@maronn-openid-connect/cli（dependencies）、@maronn-openid-connect/live-op（devDependencies）、' +
          '@maronn-openid-connect/google-login（peerDependencies, optionalDependencies）。' +
          'core はパッケージではないので、npm に残る古い core が入ります。' +
          'apps は core を apps/hono/src/oidc-provider/core から相対パスで import してください。' +
          'npm へ出すパッケージで core の関数が要るときは、experimental と同じく写しをパッケージの中に持ってください' +
          '（RELEASE.md「core は npm へ出さない」）。',
      ),
    );
  });
});

describe('assertExperimentalReleasesAreAlwaysPatch', () => {
  it('should accept a patch bump for experimental', () => {
    assert.doesNotThrow(() => {
      assertExperimentalReleasesAreAlwaysPatch([
        { file: 'a.md', bumps: { '@maronn-openid-connect/experimental': 'patch' } },
      ]);
    });
  });

  it('should accept changesets that do not release experimental', () => {
    assert.doesNotThrow(() => {
      assertExperimentalReleasesAreAlwaysPatch([
        { file: 'a.md', bumps: { '@maronn-openid-connect/cli': 'minor' } },
        { file: 'b.md', bumps: { '@maronn-openid-connect/core': 'major' } },
      ]);
    });
  });

  it('should accept an empty changeset list', () => {
    assert.doesNotThrow(() => {
      assertExperimentalReleasesAreAlwaysPatch([]);
    });
  });

  it('should reject a minor bump for experimental', () => {
    assert.throws(
      () =>
        assertExperimentalReleasesAreAlwaysPatch([
          { file: 'experimental-par.md', bumps: { '@maronn-openid-connect/experimental': 'minor' } },
        ]),
      /experimental-par\.md \(minor\)/,
    );
  });

  it('should reject a major bump for experimental', () => {
    assert.throws(
      () =>
        assertExperimentalReleasesAreAlwaysPatch([
          { file: 'breaking.md', bumps: { '@maronn-openid-connect/experimental': 'major' } },
        ]),
      /breaking\.md \(major\)/,
    );
  });
});

describe('assertPrivatePackagesAreNotVersioned', () => {
  it('should accept a config that turns versioning off for private packages', () => {
    assert.doesNotThrow(() => {
      assertPrivatePackagesAreNotVersioned({ privatePackages: { version: false, tag: false } });
    });
  });

  it('should accept the false shorthand that turns off both versioning and tagging', () => {
    assert.doesNotThrow(() => {
      assertPrivatePackagesAreNotVersioned({ privatePackages: false });
    });
  });

  it('should reject a config without privatePackages because Changesets versions them by default', () => {
    assert.throws(
      () => assertPrivatePackagesAreNotVersioned({ access: 'public' }),
      /`privatePackages\.version` を false にしてください/,
    );
  });

  it('should reject a config that keeps versioning private packages', () => {
    assert.throws(
      () => assertPrivatePackagesAreNotVersioned({ privatePackages: { version: true } }),
      /`privatePackages\.version` を false にしてください/,
    );
  });

  it('should reject a config that only omits the version key', () => {
    assert.throws(
      () => assertPrivatePackagesAreNotVersioned({ privatePackages: { tag: false } }),
      /`privatePackages\.version` を false にしてください/,
    );
  });
});

/** release.yml の changesets/action まわりだけを抜き出した workflow を組み立てる。`id: null` で id を省く。 */
const releaseWorkflowText = ({
  uses = 'changesets/action@v2',
  id = 'changesets',
  withLines = [
    'version-script: pnpm run ci:version',
    'publish-script: pnpm run ci:publish',
    'push-with-git-cli: true',
  ],
  outputReferences = ['published', 'published-packages', 'has-changesets'],
} = {}) =>
  [
    'name: Release',
    '',
    'jobs:',
    '  release:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Checkout',
    '        uses: actions/checkout@v7',
    '',
    '      - name: Create Release PR or Publish to npm',
    ...(id === null ? [] : [`        id: ${id}`]),
    `        uses: ${uses}`,
    '        with:',
    '          # 未消化の changeset があれば Version Packages PR を作成/更新する。',
    ...withLines.map((line) => `          ${line}`),
    '',
    ...outputReferences.flatMap((name, index) => [
      `      - name: Read output ${index}`,
      '        env:',
      `          VALUE: \${{ steps.changesets.outputs.${name} }}`,
      '        run: node check.mjs',
      '',
    ]),
  ].join('\n');

const assertPairing = ({ cliRange = '^3.0.2', ...workflowOptions } = {}) => {
  const workflowText = releaseWorkflowText(workflowOptions);
  assertChangesetsActionMatchesCli({ cliRange, workflow: parseWorkflow(workflowText), workflowText });
};

const V1_WITH_LINES = ['version: pnpm run ci:version', 'publish: pnpm run ci:publish'];
const V1_OUTPUT_REFERENCES = ['published', 'publishedPackages', 'hasChangesets'];

describe('parseChangesetsCliMajor', () => {
  it('should read the major of a caret range', () => {
    assert.equal(parseChangesetsCliMajor('^3.0.2'), 3);
  });

  it('should read the major of a tilde range and an exact version', () => {
    assert.equal(parseChangesetsCliMajor('~2.31.1'), 2);
    assert.equal(parseChangesetsCliMajor('3.0.3'), 3);
  });

  it('should reject a range that spans several majors', () => {
    assert.throws(() => parseChangesetsCliMajor('>=2.0.0 <4.0.0'), /major を読み取れません/);
  });

  it('should reject a missing declaration', () => {
    assert.throws(() => parseChangesetsCliMajor(undefined), /major を読み取れません/);
  });
});

describe('parseChangesetsActionMajor', () => {
  it('should read the major of a major ref and of a full version ref', () => {
    assert.equal(parseChangesetsActionMajor('changesets/action@v2'), 2);
    assert.equal(parseChangesetsActionMajor('changesets/action@v2.1.2'), 2);
  });

  it('should reject a commit SHA because its major cannot be read', () => {
    assert.throws(
      () => parseChangesetsActionMajor('changesets/action@ae32849d5ba541f9ae29e40e22a623bc13562f51'),
      /major を読み取れません/,
    );
  });
});

describe('findChangesetsActionStep', () => {
  it('should find the step that uses changesets/action', () => {
    const step = findChangesetsActionStep(parseWorkflow(releaseWorkflowText()));

    assert.equal(step.id, 'changesets');
    assert.equal(step.uses, 'changesets/action@v2');
  });

  // sub-action（changesets/action/publish など）へ移すと、この検査は何も見なくなる。
  // 黙って通さずに、検査を書き換えるよう求める。
  it('should reject a workflow without the changesets/action step', () => {
    const workflow = parseWorkflow(releaseWorkflowText({ uses: 'changesets/action/publish@v2' }));

    assert.throws(() => findChangesetsActionStep(workflow), /changesets\/action を使うステップがありません/);
  });
});

describe('collectStepOutputReferences', () => {
  it('should collect each referenced output name once', () => {
    const text = [
      "if: steps.changesets.outputs.published == 'true'",
      'PUBLISHED_PACKAGES: ${{ steps.changesets.outputs.published-packages }}',
      'HAS_CHANGESETS: ${{ steps.changesets.outputs.has-changesets }}',
      'OTHER: ${{ steps.changesets.outputs.published }}',
    ].join('\n');

    assert.deepEqual(collectStepOutputReferences(text, 'changesets'), [
      'published',
      'published-packages',
      'has-changesets',
    ]);
  });

  // 改名の経緯をコメントに残しても、存在しない出力の参照として数えない。
  it('should skip comment lines', () => {
    const text = '# v1 の steps.changesets.outputs.publishedPackages は v2 で改名された\n';

    assert.deepEqual(collectStepOutputReferences(text, 'changesets'), []);
  });

  it('should not collect the outputs of another step', () => {
    assert.deepEqual(collectStepOutputReferences('${{ steps.build.outputs.published }}', 'changesets'), []);
  });
});

describe('assertChangesetsActionMatchesCli', () => {
  it('should accept changesets/action@v2 with @changesets/cli 3 and the v2 inputs and outputs', () => {
    assert.doesNotThrow(() => assertPairing());
  });

  it('should accept changesets/action@v1 with @changesets/cli 2 and the v1 inputs and outputs', () => {
    assert.doesNotThrow(() =>
      assertPairing({
        cliRange: '^2.31.1',
        uses: 'changesets/action@v1',
        withLines: V1_WITH_LINES,
        outputReferences: V1_OUTPUT_REFERENCES,
      }),
    );
  });

  // 2026-09-03 に Dependabot が @changesets/cli だけを 3 系に上げ、changesets/action@v1 のまま
  // CLI 3 の publish を検出できない状態が 7 週間続いた。その PR を赤くする。
  it('should reject changesets/action@v1 with @changesets/cli 3', () => {
    assert.throws(
      () =>
        assertPairing({
          uses: 'changesets/action@v1',
          withLines: V1_WITH_LINES,
          outputReferences: V1_OUTPUT_REFERENCES,
        }),
      /changesets\/action@v1 を使っていますが、@changesets\/cli v3 と組むのは changesets\/action@v2 です/,
    );
  });

  it('should reject changesets/action@v2 with @changesets/cli 2', () => {
    assert.throws(
      () => assertPairing({ cliRange: '^2.31.1' }),
      /@changesets\/cli v2 と組むのは changesets\/action@v1 です/,
    );
  });

  // 次の major の組み合わせは、action 側の対応を確かめるまで分からない。黙って通さない。
  it('should reject a @changesets/cli major that has no registered changesets/action', () => {
    assert.throws(
      () => assertPairing({ cliRange: '^4.0.0' }),
      /@changesets\/cli v4 と組む changesets\/action の major が登録されていません/,
    );
  });

  // v1 の入力名のまま v2 に上げると、publish-script が渡らない。
  it('should reject an input that changesets/action@v2 does not have', () => {
    assert.throws(
      () => assertPairing({ withLines: ['version: pnpm run ci:version', 'publish: pnpm run ci:publish'] }),
      /changesets\/action@v2 に無い入力を渡しています: version, publish/,
    );
  });

  // v1 の出力名のままだと空文字列が届き、provenance 検証の対象が空になる。
  it('should reject an output that changesets/action@v2 does not have', () => {
    assert.throws(
      () => assertPairing({ outputReferences: ['published', 'publishedPackages', 'hasChangesets'] }),
      /changesets\/action@v2 に無い出力を参照しています: publishedPackages, hasChangesets/,
    );
  });

  it('should reject a changesets/action step without an id', () => {
    assert.throws(() => assertPairing({ id: null, outputReferences: [] }), /ステップに id がありません/);
  });
});
