'use strict';

require('../config');
const axios = require('axios');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const BASE_URL = String(
  process.env.MANI_MODE_API_BASE || 'https://mani-mode-api-production.up.railway.app'
).replace(/\/+$/, '');
const MAX_DOWNLOAD_BYTES = 128 * 1024 * 1024;
const TIMEOUT_MS = 60000;

function payloadOf(data) {
  return data?.result && typeof data.result === 'object' ? data.result : data;
}

async function apiGet(route, params = {}) {
  const { data } = await axios.get(`${BASE_URL}${route}`, {
    params,
    timeout: TIMEOUT_MS,
    headers: { Accept: 'application/json' },
  });
  if (!data || data.status === false || data.success === false) {
    throw new Error(data?.error || data?.message || 'Mani Mode API returned no usable result.');
  }
  return data;
}

function getAllMedia(url) {
  return apiGet('/api/allmedia', { url: String(url).trim() });
}

function getYouTubeAudio(url) {
  return apiGet('/api/ytmp3', { url: String(url).trim() });
}

function getYouTubeVideo(url) {
  return apiGet('/api/ytmp4', { url: String(url).trim() });
}

function getTikTokVideo(url) {
  return apiGet('/api/ttdl', { url: String(url).trim() });
}

function mediaUrl(value) {
  return typeof value === 'string' && /^https:\/\//i.test(value) ? value : '';
}

function inferExtension(url, fallback = 'bin') {
  try {
    const parsed = new URL(url);
    const mime = String(parsed.searchParams.get('mime') || '').toLowerCase();
    if (mime.includes('audio/mp4')) return 'm4a';
    if (mime.includes('audio/mpeg')) return 'mp3';
    if (mime.includes('audio/webm')) return 'webm';
    if (mime.includes('audio/ogg')) return 'ogg';
    if (mime.includes('video/mp4')) return 'mp4';
  } catch {}
  const ext = String(fallback || '').toLowerCase().replace(/^\./, '');
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : 'bin';
}

function pickAudio(data) {
  const result = payloadOf(data) || {};
  const direct = mediaUrl(result.download_url || result.downloadUrl || result.best_audio_url || result.bestAudioUrl);
  if (direct) return { url: direct, ext: inferExtension(direct, result.container || 'm4a'), type: 'audio' };

  const audio = result.audio;
  const audioDirect = mediaUrl(typeof audio === 'string' ? audio : audio?.url || audio?.download_url);
  if (audioDirect) return { url: audioDirect, ext: inferExtension(audioDirect, audio?.container || 'm4a'), type: 'audio' };

  const audioFormats = Array.isArray(audio) ? audio : Array.isArray(result.formats) ? result.formats : [];
  const candidates = audioFormats.filter(format => {
    if (!mediaUrl(format?.url)) return false;
    const ext = String(format.ext || format.container || '').toLowerCase();
    const hasVideo = format.hasVideo === true || Number(format.height) > 0 || (format.vcodec && format.vcodec !== 'none');
    const hasAudio = format.hasAudio === true || (format.acodec && format.acodec !== 'none') || ['mp3', 'm4a', 'aac', 'ogg', 'opus'].includes(ext);
    return hasAudio && !hasVideo;
  });
  candidates.sort((a, b) => Number(b.audioBitrate || b.abr || 0) - Number(a.audioBitrate || a.abr || 0));
  const best = candidates[0];
  return best ? { url: best.url, ext: inferExtension(best.url, best.ext || best.container || 'm4a'), type: 'audio' } : null;
}

function isMusicUrl(url) {
  try {
    return /music/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function pickVideo(data) {
  const result = payloadOf(data) || {};
  const direct = mediaUrl(result.no_watermark || result.video || result.download_url || result.downloadUrl);
  // For photo posts some sources put the song (an audio file on a *-music
  // host) in the video field — never treat that as a video.
  if (direct && !isMusicUrl(direct)) return { url: direct, ext: inferExtension(direct, 'mp4'), type: 'video', title: result.title || '' };

  const formats = Array.isArray(result.formats)
    ? result.formats
    : Array.isArray(result.formats_with_audio_video) ? result.formats_with_audio_video : [];
  const candidates = formats.filter(format => {
    if (!mediaUrl(format?.url) || isMusicUrl(format.url)) return false;
    // Require real video evidence: a height or an actual video codec.
    // Audio-only formats (height 0, no vcodec) are music, not video.
    return Number(format.height) > 0 || (format.vcodec && String(format.vcodec).toLowerCase() !== 'none');
  });
  const underLimit = candidates.filter(format => !Number(format.filesize || format.filesize_approx) || Number(format.filesize || format.filesize_approx) <= MAX_DOWNLOAD_BYTES);
  const pool = underLimit.length ? underLimit : candidates;
  pool.sort((a, b) => {
    const audioScore = Number(b.hasAudio === true) - Number(a.hasAudio === true);
    if (audioScore) return audioScore;
    const mp4Score = Number(String(b.ext || b.container).toLowerCase() === 'mp4') - Number(String(a.ext || a.container).toLowerCase() === 'mp4');
    return mp4Score || Number(b.height || 0) - Number(a.height || 0);
  });
  const best = pool[0];
  return best ? { url: best.url, ext: inferExtension(best.url, best.ext || best.container || 'mp4'), type: 'video', title: result.title || '' } : null;
}

function pickImage(data) {
  const result = payloadOf(data) || {};
  const direct = mediaUrl(result.image || result.image_url);
  if (direct) return { url: direct, ext: inferExtension(direct, 'jpg'), type: 'image', title: result.title || '' };
  const images = Array.isArray(result.images) ? result.images : [];
  const firstImage = images.map(mediaUrl).find(Boolean);
  if (firstImage) return { url: firstImage, ext: inferExtension(firstImage, 'jpg'), type: 'image', title: result.title || '' };
  const formats = Array.isArray(result.formats) ? result.formats : [];
  const best = formats.find(format => mediaUrl(format?.url) && /^(jpe?g|png|webp|gif)$/i.test(String(format.ext || '')));
  return best ? { url: best.url, ext: inferExtension(best.url, best.ext), type: 'image', title: result.title || '' } : null;
}

function pickAllMedia(data, preference = 'video') {
  const ordered = preference === 'audio'
    ? [pickAudio(data), pickVideo(data), pickImage(data)]
    : [pickVideo(data), pickImage(data), pickAudio(data)];
  return ordered.find(Boolean) || null;
}

async function downloadToTemp(url, extension = 'bin', maxBytes = MAX_DOWNLOAD_BYTES) {
  const link = mediaUrl(url);
  if (!link) throw new Error('Mani Mode API returned an invalid HTTPS media URL.');
  const ext = inferExtension(link, extension);
  const target = path.join(os.tmpdir(), `annu-don-mani-${randomUUID()}.${ext}`);
  let received = 0;
  try {
    const response = await axios.get(link, {
      responseType: 'stream',
      timeout: 180000,
      maxContentLength: maxBytes,
      headers: { 'User-Agent': 'ANNU-DON WhatsApp Bot', Accept: '*/*' },
    });
    const length = Number(response.headers['content-length'] || 0);
    if (length > maxBytes) {
      response.data.destroy();
      throw new Error(`Media file is too large (${Math.ceil(length / 1048576)} MB).`);
    }
    const limiter = new Transform({
      transform(chunk, _encoding, callback) {
        received += chunk.length;
        if (received > maxBytes) return callback(new Error('Media file exceeded the 128 MB download limit.'));
        callback(null, chunk);
      },
    });
    await pipeline(response.data, limiter, fs.createWriteStream(target));
    const mime = String(response.headers['content-type'] || '').split(';')[0].trim();
    if (!received) throw new Error('The media server returned an empty file.');
    if (/^(text\/|application\/(json|xml))/i.test(mime)) {
      throw new Error(`The media server returned ${mime} instead of a media file.`);
    }
    return { path: target, extension: ext, mimetype: mime || 'application/octet-stream', size: received };
  } catch (error) {
    await fsp.unlink(target).catch(() => {});
    throw error;
  }
}

function titleOf(data, fallback = 'Media') {
  const result = payloadOf(data) || {};
  return String(result.title || result.name || fallback)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .slice(0, 120);
}

module.exports = {
  BASE_URL,
  MAX_DOWNLOAD_BYTES,
  apiGet,
  getAllMedia,
  getYouTubeAudio,
  getYouTubeVideo,
  getTikTokVideo,
  pickAudio,
  pickVideo,
  pickImage,
  pickAllMedia,
  downloadToTemp,
  titleOf,
};
