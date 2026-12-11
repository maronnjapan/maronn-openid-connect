import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { badgeOf, ledgerSidebar } from '../sidebar.mjs';

describe('badgeOf', () => {
  it('marks a record that waits for a person or to be built', () => {
    assert.equal(badgeOf({ status: 'discussing' }, 'work').text, '要相談');
    assert.equal(badgeOf({ status: 'proposed', assessment: 'needs-choice' }, 'case').text, '合意待ち');
    assert.equal(badgeOf({ status: 'implemented', agreed: false }, 'plan').text, '確認待ち');
    assert.equal(badgeOf({ status: 'proposed', assessment: 'spec-defined' }, 'case').text, '実装前');
  });

  it('leaves a record a person confirmed unmarked', () => {
    assert.equal(badgeOf({ status: 'implemented', agreed: true }, 'case'), undefined);
  });
});

describe('ledgerSidebar', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ledger-sidebar-'));
  after(() => rmSync(directory, { recursive: true, force: true }));

  const write = (path, lines) => {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), lines.join('\n'));
  };
  write('dpop-nonce/index.md', [
    '---',
    'title: DPoP の nonce',
    'status: implemented',
    'started: 2026-12-06',
    '---',
    '## 実装方針',
    '',
    '1. [拒否する](./reject/)',
    '2. [残す](./keep/)',
    '',
  ]);
  write('dpop-nonce/keep/index.md', ['---', 'title: 残す', 'status: implemented', 'agreed: { on: 2026-12-06 }', '---', '']);
  write('dpop-nonce/reject/index.md', ['---', 'title: 拒否する', 'status: implemented', '---', '## 検討事項', '', '1. [再利用](./nonce-reuse/)', '']);
  write('dpop-nonce/reject/nonce-reuse.md', ['---', 'title: 再利用', 'status: proposed', 'assessment: needs-choice', '---', '']);
  write('older-work/index.md', ['---', 'title: 前の対応', 'status: implemented', 'started: 2026-11-01', 'agreed: { on: 2026-11-02 }', '---', '']);

  it('lists each work as one group in the order to read it: the work, then each plan followed by its cases', () => {
    const [group, older] = ledgerSidebar(directory);
    assert.deepEqual([group.label, older.label], ['DPoP の nonce', '前の対応']);
    assert.equal(group.collapsed, true);
    assert.deepEqual(group.items.map(({ label, slug }) => [label, slug]), [
      ['対応の全体', 'dpop-nonce'],
      ['方針 1：拒否する', 'dpop-nonce/reject'],
      ['ケース：再利用', 'dpop-nonce/reject/nonce-reuse'],
      ['方針 2：残す', 'dpop-nonce/keep'],
    ]);
  });

  it('marks the records that wait, and indents the cases under their plan', () => {
    const [group, older] = ledgerSidebar(directory);
    assert.deepEqual(group.items.map(({ badge }) => badge?.text), ['確認待ち', '確認待ち', '合意待ち', undefined]);
    assert.deepEqual(group.items.map(({ attrs }) => attrs?.class), [undefined, undefined, 'ledger-sidebar-case', undefined]);
    assert.deepEqual(older.items, [{ label: '対応の全体', slug: 'older-work' }]);
  });
});
