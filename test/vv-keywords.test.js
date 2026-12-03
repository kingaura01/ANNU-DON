'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const storeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'annu-don-vv-'));
const storePath = path.join(storeDirectory, 'vv-keywords.json');
process.env.VV_KEYWORDS_FILE = storePath;

const {
  loadKeywords,
  addKeyword,
  removeKeyword
} = require('../lib/vv-keywords');

test('custom keyword is saved and loaded after a fresh store read', () => {
  const keywords = loadKeywords(['beautiful']);
  const result = addKeyword(keywords, 'My Custom Trigger');

  assert.deepEqual(result, { added: true, keyword: 'my custom trigger' });
  assert.deepEqual(loadKeywords(['beautiful']), ['beautiful', 'my custom trigger']);
});

test('removing a keyword is persisted', () => {
  const keywords = loadKeywords(['beautiful']);
  const result = removeKeyword(keywords, 'MY CUSTOM TRIGGER');

  assert.deepEqual(result, { removed: true, keyword: 'my custom trigger' });
  assert.deepEqual(loadKeywords(['beautiful']), ['beautiful']);
});

test('duplicate keywords are rejected case-insensitively', () => {
  const keywords = loadKeywords(['beautiful']);
  const result = addKeyword(keywords, 'BEAUTIFUL');

  assert.equal(result.added, false);
  assert.equal(result.reason, 'exists');
});

test.after(() => {
  delete process.env.VV_KEYWORDS_FILE;
  fs.rmSync(storeDirectory, { recursive: true, force: true });
});
