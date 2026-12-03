'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { unwrapQuotedEnvelope } = require('../lib/vv-message');

test('unwraps a direct view-once message without changing its wrapper', () => {
  const message = { viewOnceMessageV2: { message: { imageMessage: {} } } };
  assert.equal(unwrapQuotedEnvelope(message), message);
});

test('unwraps the plugin quoted wrapper', () => {
  const message = { viewOnceMessageV2: { message: { videoMessage: {} } } };
  assert.equal(unwrapQuotedEnvelope({ msg: message }), message);
});

test('unwraps a full Baileys envelope used by reaction triggers', () => {
  const message = { viewOnceMessageV2Extension: { message: { audioMessage: {} } } };
  const envelope = { key: { id: 'quoted-id' }, message };
  assert.equal(unwrapQuotedEnvelope(envelope), message);
});
