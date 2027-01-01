import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { publishRagData } from './publish-rag-data.mjs';

describe('publishRagData', () => {
  let directory;
  let remote;
  let repository;
  let file;

  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commitToMain = (message) => {
    git(repository, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', message);
    git(repository, 'push', '-q', 'origin', 'HEAD:main');
    return git(repository, 'rev-parse', 'HEAD');
  };
  const publish = (sha, text) => {
    writeFileSync(file, text);
    return publishRagData({ repository, file, sha, log: () => {} });
  };

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'rag-data-'));
    remote = join(directory, 'remote.git');
    repository = join(directory, 'clone');
    file = join(directory, 'built.jsonl');
    git(directory, 'init', '-q', '--bare', '-b', 'main', remote);
    git(directory, 'init', '-q', '-b', 'main', repository);
    git(repository, 'remote', 'add', 'origin', remote);
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('should create the branch with the data as its only file', () => {
    const sha = commitToMain('first');

    assert.equal(publish(sha, '{"id":"a"}\n'), true);

    assert.equal(git(remote, 'ls-tree', '-r', '--name-only', 'rag-data'), 'chunks.jsonl');
    assert.equal(git(remote, 'show', 'rag-data:chunks.jsonl'), '{"id":"a"}');
  });

  it('should replace the data before it without keeping it in the history of the branch', () => {
    publish(commitToMain('first'), '{"id":"a"}\n');
    const before = git(remote, 'rev-parse', 'rag-data');

    publish(commitToMain('second'), '{"id":"b"}\n');

    assert.equal(git(remote, 'show', 'rag-data:chunks.jsonl'), '{"id":"b"}');
    assert.equal(git(remote, 'rev-list', '--count', 'rag-data'), '1');
    assert.notEqual(git(remote, 'rev-parse', 'rag-data'), before);
  });

  it('should leave main and the working tree as they are', () => {
    const sha = commitToMain('first');

    publish(sha, '{"id":"a"}\n');

    assert.equal(git(remote, 'rev-parse', 'main'), sha);
    assert.equal(git(repository, 'rev-parse', 'HEAD'), sha);
    assert.equal(git(repository, 'status', '--porcelain'), '');
  });

  it('should keep the newer data when the run of an older commit of main is run again', () => {
    const older = commitToMain('first');
    publish(commitToMain('second'), '{"id":"new"}\n');

    assert.equal(publish(older, '{"id":"old"}\n'), false);

    assert.equal(git(remote, 'show', 'rag-data:chunks.jsonl'), '{"id":"new"}');
  });

  it('should fail and keep the data when the file is missing', () => {
    const sha = commitToMain('first');
    publish(sha, '{"id":"a"}\n');

    assert.throws(() => publishRagData({ repository, file: join(directory, 'missing.jsonl'), sha, log: () => {} }));

    assert.equal(git(remote, 'show', 'rag-data:chunks.jsonl'), '{"id":"a"}');
  });
});
