'use strict';

const axios = require('axios');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const BASE_URL = String(process.env.BJ_DEV_API_BASE || 'https://apis-bj-dev.vercel.app').replace(/\/+$/, '');
const API_KEY = String(process.env.BJ_DEV_API_KEY || process.env.BJ_API_KEY || '').trim();
const TIMEOUT = 60000;

function collectMediaUrl(value, seen = new Set()) {
  if (!value || seen.has(value)) return null;
  if (typeof value === 'string') {
    const match = value.match(/https?:\/\/[^\s"'<>]+/i);
    return match?.[0]?.replace(/[),]}]+$/, '') || null;
  }
  if (typeof value !== 'object') return null;
  seen.add(value);
  for (const key of ['url', 'audio', 'audioUrl', 'downloadUrl', 'download_url', 'link', 'result', 'data']) {
    const found = collectMediaUrl(value[key], seen);
    if (found) return found;
  }
  for (const item of Object.values(value)) {
    const found = collectMediaUrl(item, seen);
    if (found) return found;
  }
  return null;
}

async function downloadBjDevAudio(query) {
  if (!API_KEY) throw new Error('BJ_DEV_API_KEY is not configured.');
  const response = await axios.get(`${BASE_URL}/downloaders/ytmp3`, {
    params: { query: String(query).trim(), limit: '1', apikey: API_KEY },
    headers: { 'x-apikey': API_KEY, Accept: 'application/json' },
    timeout: TIMEOUT,
    validateStatus: status => status >= 200 && status < 500,
  });
  if (response.status >= 400) throw new Error(`BJ-Dev API returned HTTP ${response.status}.`);
  const data = response.data;
  if (data?.status === false || data?.success === false) {
    throw new Error(data?.message || data?.error || 'BJ-Dev API did not return a result.');
  }
  const mediaUrl = collectMediaUrl(data);
  if (!mediaUrl) throw new Error('BJ-Dev API did not return an audio URL.');

  const output = path.join(os.tmpdir(), `annu-don-bj-${randomUUID()}.mp3`);
  try {
    const media = await axios.get(mediaUrl, {
      responseType: 'stream',
      timeout: 180000,
      maxContentLength: 128 * 1024 * 1024,
      headers: { 'User-Agent': 'ANNU-DON WhatsApp Bot', Accept: '*/*' },
    });
    await new Promise((resolve, reject) => {
      const writer = fs.createWriteStream(output);
      media.data.pipe(writer);
      writer.on('finish', resolve);
      writer.on('error', reject);
      media.data.on('error', reject);
    });
    const info = await fsp.stat(output);
    if (!info.size) throw new Error('BJ-Dev audio file is empty.');
    return { path: output, title: data?.title || data?.result?.title || 'YouTube audio' };
  } catch (error) {
    await fsp.unlink(output).catch(() => {});
    throw error;
  }
}

module.exports = { BASE_URL, API_KEY, downloadBjDevAudio };
