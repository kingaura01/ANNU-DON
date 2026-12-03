'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_KEYWORDS = [
  '⚡', '💜', '✨', '⚡', '💜', '💜', '⚡', '⚡', '👑', '💜',
  'nice', 'good', 'cute', 'beautiful', 'gorgeous', 'lovely',
  'wow', 'super', 'amazing', 'queen', 'princess', 'rose', 'enjoy', '😍', '🥰',
  '🌝', '🥵', '💋', '👍', '🌚', '😩', '❤️'
];

function getStorePath() {
  return process.env.VV_KEYWORDS_FILE ||
    path.join(process.env.SESSION_FOLDER || 'session', 'vv-keywords.json');
}

function normalise(value) {
  return String(value || '').trim().toLowerCase();
}

function uniqueKeywords(keywords) {
  const seen = new Set();
  return keywords.filter((keyword) => {
    const value = String(keyword).trim();
    const key = normalise(value);
    if (!value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function loadKeywords(defaults = DEFAULT_KEYWORDS) {
  const storePath = getStorePath();
  try {
    const saved = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    if (Array.isArray(saved)) return uniqueKeywords(saved);
    if (Array.isArray(saved.keywords)) return uniqueKeywords(saved.keywords);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn(`[VV-Keywords] Could not read ${storePath}: ${error.message}`);
    }
  }
  return uniqueKeywords(defaults);
}

function saveKeywords(keywords) {
  const storePath = getStorePath();
  const directory = path.dirname(storePath);
  fs.mkdirSync(directory, { recursive: true });
  const temporaryPath = `${storePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify({ keywords: uniqueKeywords(keywords) }, null, 2)}\n`);
  fs.renameSync(temporaryPath, storePath);
}

function addKeyword(keywords, value) {
  const keyword = normalise(value);
  if (!keyword) return { added: false, reason: 'empty' };
  if (keywords.some((item) => normalise(item) === keyword)) {
    return { added: false, reason: 'exists', keyword };
  }
  keywords.push(keyword);
  saveKeywords(keywords);
  return { added: true, keyword };
}

function removeKeyword(keywords, value) {
  const keyword = normalise(value);
  const index = keywords.findIndex((item) => normalise(item) === keyword);
  if (index === -1) return { removed: false, reason: 'missing', keyword };
  keywords.splice(index, 1);
  saveKeywords(keywords);
  return { removed: true, keyword };
}

module.exports = {
  DEFAULT_KEYWORDS,
  getStorePath,
  loadKeywords,
  saveKeywords,
  addKeyword,
  removeKeyword
};
