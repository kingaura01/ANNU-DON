'use strict';

require('../config');
const axios = require('axios');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

// ffmpeg ships with the bot (nixpacks system package, with the
// @ffmpeg-installer binary as fallback) and is already used for muxing.
let FFMPEG_BIN = 'ffmpeg';
try {
  FFMPEG_BIN = require('@ffmpeg-installer/ffmpeg').path || 'ffmpeg';
} catch {}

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
    throw new Error(data?.error || data?.message || 'ANNU-DON API returned no usable result.');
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
    if (Number(format.height) > 0 || (format.vcodec && String(format.vcodec).toLowerCase() !== 'none')) return true;
    // Exception: some upstreams (notably Facebook via AllMediaSaver) report
    // their muxed progressive MP4 with height 0 and no codec fields, flagged
    // only by hasAudio. Admit those video containers; truly audio-only files
    // carry audio extensions (m4a/mp3/...), not mp4/webm/mov/mkv.
    const ext = String(format.ext || format.container || '').toLowerCase();
    return format.hasAudio === true && ['mp4', 'webm', 'mov', 'mkv'].includes(ext);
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

// ============================================
// FACEBOOK — audio-safe selection
// ============================================
// Facebook serves most modern videos as DASH: several VIDEO-ONLY mp4
// renditions (hasAudio:false) plus a separate audio-only stream. The
// upstream worker also lists ONE muxed progressive MP4, but reports it
// with height 0, filesize 0 and no codec fields (flagged hasAudio:true).
// The generic picker used to reject that entry and happily pick the
// tallest video-only rendition — the file played with NO SOUND.
// Strategy: prefer the muxed rendition and verify it by probing; if no
// muxed rendition exists, download the best video-only rendition plus
// the separate audio stream and merge them with ffmpeg. A file is only
// returned once probing proves it has BOTH a video and an audio stream.
function facebookCandidates(data) {
  const result = payloadOf(data) || {};
  const formats = Array.isArray(result.formats) ? result.formats : [];

  const muxedPool = formats.filter(format => {
    if (!mediaUrl(format?.url) || isMusicUrl(format.url)) return false;
    const ext = String(format.ext || format.container || '').toLowerCase();
    return format.hasAudio === true && ['mp4', 'webm', 'mov', 'mkv'].includes(ext);
  });
  muxedPool.sort((a, b) => Number(b.height || 0) - Number(a.height || 0));
  const muxed = muxedPool[0]
    ? { url: muxedPool[0].url, ext: inferExtension(muxedPool[0].url, muxedPool[0].ext || 'mp4') }
    : null;

  const videoOnly = formats.filter(format => {
    if (!mediaUrl(format?.url) || isMusicUrl(format.url)) return false;
    if (format.hasAudio === true) return false;
    return Number(format.height) > 0 || (format.vcodec && String(format.vcodec).toLowerCase() !== 'none');
  });
  const underLimit = videoOnly.filter(format => {
    const size = Number(format.filesize || format.filesize_approx);
    return !size || size <= MAX_DOWNLOAD_BYTES;
  });
  const pool = underLimit.length ? underLimit : videoOnly;
  pool.sort((a, b) => Number(b.height || 0) - Number(a.height || 0));
  const audio = pickAudio(data);
  const split = pool[0] && audio?.url
    ? {
        videoUrl: pool[0].url,
        videoExt: inferExtension(pool[0].url, pool[0].ext || 'mp4'),
        audioUrl: audio.url,
        audioExt: audio.ext || 'm4a',
      }
    : null;
  // All video-only renditions, tallest first — the merge path tries them
  // in order because some are VP9, which WhatsApp rejects inside an MP4
  // container; an H.264 rendition is preferred when one exists.
  const videoOnlyPool = pool.map(format => ({
    url: format.url,
    ext: inferExtension(format.url, format.ext || 'mp4'),
    height: Number(format.height || 0),
  }));

  return { muxed, split, videoOnlyPool, audioPick: audio?.url ? { url: audio.url, ext: audio.ext || 'm4a' } : null };
}

function probeStreams(filePath) {
  return new Promise(resolve => {
    let out = '';
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      const lines = out.split('\n').filter(line => line.includes('Stream #'));
      const videoLine = lines.find(line => line.includes(': Video:'));
      const audioLine = lines.find(line => line.includes(': Audio:'));
      resolve({
        hasVideo: Boolean(videoLine),
        hasAudio: Boolean(audioLine),
        videoCodec: videoLine ? (videoLine.split(': Video:')[1].trim().split(/[\s,]/)[0] || '') : '',
        audioCodec: audioLine ? (audioLine.split(': Audio:')[1].trim().split(/[\s,]/)[0] || '') : '',
      });
    };
    let child;
    try {
      child = spawn(FFMPEG_BIN, ['-hide_banner', '-i', filePath]);
    } catch {
      return resolve({ hasVideo: false, hasAudio: false, videoCodec: '', audioCodec: '' });
    }
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} done(); }, 30000);
    child.stderr.on('data', chunk => { out += chunk.toString(); });
    child.on('error', () => { clearTimeout(timer); resolve({ hasVideo: false, hasAudio: false, videoCodec: '', audioCodec: '' }); });
    child.on('close', () => { clearTimeout(timer); done(); });
  });
}

function mergeVideoAudio(videoPath, audioPath) {
  const outPath = path.join(os.tmpdir(), `annu-don-merged-${randomUUID()}.mp4`);
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, [
      '-y', '-i', videoPath, '-i', audioPath,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c', 'copy', '-shortest', '-movflags', '+faststart',
      outPath,
    ]);
    let err = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      reject(new Error('Audio/video merge timed out.'));
    }, 180000);
    child.stderr.on('data', chunk => { err += chunk.toString(); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) return resolve(outPath);
      reject(new Error(`ffmpeg merge failed (${code}): ${err.slice(-300)}`));
    });
  });
}

// Downloads a Facebook video and guarantees the returned file contains
// an audio stream. Returns { path, extension, mimetype, title, type,
// temps } where `temps` are extra temp files the caller must delete.
// Throws (deleting its own temp files) when no audio-bearing file can
// be produced — a silent video is never returned.
async function getFacebookVideoFile(url) {
  const data = await getAllMedia(url);
  const title = titleOf(data, 'Facebook Video');
  const { muxed, split, videoOnlyPool, audioPick } = facebookCandidates(data);
  if (!muxed && !split) {
    throw new Error('Is video ki koi downloadable quality nahi mili. Please try another Facebook link.');
  }
  const temps = [];
  const track = filePath => { temps.push(filePath); return filePath; };
  try {
    if (muxed) {
      const file = await downloadToTemp(muxed.url, muxed.ext);
      track(file.path);
      const streams = await probeStreams(file.path);
      if (streams.hasVideo && streams.hasAudio) {
        return {
          path: file.path,
          extension: file.extension,
          mimetype: 'video/mp4',
          title,
          type: 'video',
          temps: temps.filter(p => p !== file.path),
        };
      }
      await fsp.unlink(file.path).catch(() => {});
      temps.splice(temps.indexOf(file.path), 1);
    }
    if (split && audioPick) {
      const audioFile = await downloadToTemp(audioPick.url, audioPick.ext);
      track(audioFile.path);
      // Try renditions tallest-first (max 3): prefer the first H.264 one,
      // because VP9-in-MP4 can be rejected by WhatsApp. If none is H.264,
      // merge the tallest anyway — a playable-with-sound file beats none.
      let fallbackMerged = null;
      for (const candidate of videoOnlyPool.slice(0, 3)) {
        const videoFile = await downloadToTemp(candidate.url, candidate.ext);
        track(videoFile.path);
        const vStreams = await probeStreams(videoFile.path);
        if (!vStreams.hasVideo) continue;
        const mergedPath = track(await mergeVideoAudio(videoFile.path, audioFile.path));
        const streams = await probeStreams(mergedPath);
        if (!streams.hasVideo || !streams.hasAudio) continue;
        if (!fallbackMerged) fallbackMerged = mergedPath;
        if (streams.videoCodec === 'h264') { fallbackMerged = mergedPath; break; }
      }
      if (fallbackMerged) {
        const stats = await fsp.stat(fallbackMerged);
        return {
          path: fallbackMerged,
          extension: 'mp4',
          mimetype: 'video/mp4',
          title,
          type: 'video',
          size: stats.size,
          temps: temps.filter(p => p !== fallbackMerged),
        };
      }
    }
    throw new Error('Video mil gayi lekin us ke sath audio nahi mil saka — silent video nahi bheji ja rahi. Please try again later.');
  } catch (error) {
    await Promise.all(temps.map(p => fsp.unlink(p).catch(() => {})));
    throw error;
  }
}

async function downloadToTemp(url, extension = 'bin', maxBytes = MAX_DOWNLOAD_BYTES) {
  const link = mediaUrl(url);
  if (!link) throw new Error('ANNU-DON API returned an invalid HTTPS media URL.');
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
  facebookCandidates,
  probeStreams,
  mergeVideoAudio,
  getFacebookVideoFile,
  downloadToTemp,
  titleOf,
};
