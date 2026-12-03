'use strict';

/**
 * Baileys can expose a quoted message either as the content itself, as a
 * wrapper with `msg`, or as a full message envelope with `key` and `message`.
 * Normalize those shapes without unwrapping the view-once container itself.
 */
function unwrapQuotedEnvelope(value) {
  let current = value;

  for (let i = 0; i < 8 && current && typeof current === 'object'; i += 1) {
    if (current.msg && typeof current.msg === 'object') {
      current = current.msg;
      continue;
    }

    if (current.key && current.message && typeof current.message === 'object') {
      current = current.message;
      continue;
    }

    break;
  }

  return current;
}

module.exports = { unwrapQuotedEnvelope };
