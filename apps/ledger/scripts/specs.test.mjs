import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { SPECS, parseSpecReference, specFileOf, specNameBefore, specUrlOf } from '../specs.mjs';

const SPECS_DIRECTORY = new URL('../specs/', import.meta.url);

describe('parseSpecReference', () => {
  it('reads the name of a spec and its section, of a body or an appendix', () => {
    assert.deepEqual(parseSpecReference('RFC 6749 §4.1.2'), { name: 'RFC 6749', section: '4.1.2' });
    assert.deepEqual(parseSpecReference('OIDC Core 1.0 §A.1'), { name: 'OIDC Core 1.0', section: 'A.1' });
    assert.deepEqual(parseSpecReference('JARM'), { name: 'JARM', section: undefined });
  });

  it('returns nothing for a source written another way', () => {
    assert.equal(parseSpecReference('RFC 6749 §'), undefined);
    assert.equal(parseSpecReference('§4.1.2'), undefined);
  });
});

describe('specUrlOf', () => {
  it('links a section of an RFC to its place in the RFC Editor page', () => {
    assert.equal(specUrlOf('RFC 6749 §4.1.2'), 'https://www.rfc-editor.org/rfc/rfc6749.html#section-4.1.2');
    assert.equal(specUrlOf('RFC 6749 §B'), 'https://www.rfc-editor.org/rfc/rfc6749.html#appendix-B');
    assert.equal(specUrlOf('RFC 6749'), 'https://www.rfc-editor.org/rfc/rfc6749.html');
  });

  it('links a section of another spec in the way its page names its sections', () => {
    assert.equal(specUrlOf('OIDC Core 1.0 §6.3.3'), 'https://openid.net/specs/openid-connect-core-1_0.html#rfc.section.6.3.3');
    assert.equal(specUrlOf('JARM §2.3.1'), 'https://openid.net/specs/oauth-v2-jarm.html#section-2.3.1');
    assert.equal(specUrlOf('JARM §A'), 'https://openid.net/specs/oauth-v2-jarm.html#appendix-A');
    assert.equal(specUrlOf('FAPI 1.0 Advanced §5.2.2'), 'https://openid.net/specs/openid-financial-api-part-2-1_0.html#rfc.section.5.2.2');
    assert.equal(specUrlOf('FAPI 2.0 Security Profile §5.3.2.1'), 'https://openid.net/specs/fapi-security-profile-2_0-final.html#section-5.3.2.1');
    assert.equal(specUrlOf('FAPI 2.0 Security Profile §A'), 'https://openid.net/specs/fapi-security-profile-2_0-final.html#appendix-A');
  });

  it('returns nothing for a spec it does not know', () => {
    assert.equal(specUrlOf('OAuth 2.1 §4.1.2'), undefined);
  });
});

describe('specNameBefore', () => {
  it('reads the name of the spec written just before a section', () => {
    assert.equal(specNameBefore('拒否は RFC 6749 '), 'RFC 6749');
    assert.equal(specNameBefore('検証を定める OIDC Core 1.0 '), 'OIDC Core 1.0');
    assert.equal(specNameBefore('JARM '), 'JARM');
    assert.equal(specNameBefore('求めるのは FAPI 2.0 Security Profile '), 'FAPI 2.0 Security Profile');
  });

  it('returns nothing when the section stands alone', () => {
    assert.equal(specNameBefore('同じ '), undefined);
    assert.equal(specNameBefore('RFC 6749 の '), undefined);
  });
});

describe('the copies of the specs', () => {
  const readme = readFileSync(new URL('README.md', SPECS_DIRECTORY), 'utf8');
  const copies = readdirSync(SPECS_DIRECTORY).filter((file) => file.endsWith('.txt') || (file.endsWith('.md') && file !== 'README.md'));

  it('keeps a copy of every spec of the list, named in specs/README.md', () => {
    for (const [name, { file }] of Object.entries(SPECS)) {
      assert.ok(existsSync(new URL(file, SPECS_DIRECTORY)), `${name}: specs/${file}`);
      assert.ok(readme.includes(`\`${file}\``), `${name}: specs/README.md names ${file}`);
    }
  });

  it('names every copy, by the list or as an RFC, so a record can quote it', () => {
    const named = new Set(Object.values(SPECS).map(({ file }) => file));
    for (const file of copies) {
      const rfc = /^rfc(\d+)\.txt$/.exec(file);
      assert.ok(named.has(file) || (rfc && specFileOf(`RFC ${rfc[1]}`) === file), `specs/${file} has a name in specs.mjs`);
      assert.ok(readme.includes(`\`${file}\``), `specs/README.md names ${file}`);
    }
  });
});
