'use strict';

const { waqar } = require('../waqar');
const { YT } = require('../lib/yt');
const {
  getYouTubeVideo,
  getAllMedia,
  pickVideo,
  downloadToTemp,
  titleOf,
} = require('../lib/mani-mode-media');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function videoMime(file) {
  if (file.mimetype?.startsWith('video/')) return file.mimetype;
  return ({ webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska' })[file.extension] || 'video/mp4';
}

async function downloadFromMani(url) {
  let lastError;
  for (const provider of [
    { name: '/api/ytmp4', fetch: () => getYouTubeVideo(url) },
    { name: '/api/allmedia backup', fetch: () => getAllMedia(url) },
  ]) {
    try {
      const data = await provider.fetch();
      const video = pickVideo(data);
      if (!video?.url) throw new Error('No downloadable video format was returned.');
      const file = await downloadToTemp(video.url, video.ext || 'mp4');
      return { ...file, title: titleOf(data, 'YouTube video') };
    } catch (error) {
      lastError = error;
      console.warn(`[Video] Mani Mode ${provider.name} failed: ${error.message}`);
    }
  }
  throw lastError || new Error('Mani Mode did not return a video.');
}

async function sendVideo(conn, mek, query, asDocument) {
  let localFile;
  let ytFile;
  const jid = mek.key.remoteJid;
  const status = await conn.sendMessage(jid, { text: `Searching for video: ${query}` }, { quoted: mek });
  try {
    const url = /^https?:\/\//i.test(query) ? YT.cleanUrl(query) : await YT.search(query);
    try {
      localFile = await downloadFromMani(url);
      const mime = videoMime(localFile);
      const media = asDocument
        ? { document: { url: localFile.path }, mimetype: mime, fileName: `${localFile.title}.${localFile.extension}`, caption: localFile.title }
        : { video: { url: localFile.path }, mimetype: mime, fileName: `${localFile.title}.${localFile.extension}`, caption: localFile.title };
      await conn.sendMessage(jid, media, { quoted: mek });
      return;
    } catch (apiError) {
      console.warn(`[Video] Mani Mode unavailable; trying local yt-dlp: ${apiError.message}`);
      if (status?.key) await conn.sendMessage(jid, { text: 'Mani Mode download failed; trying the local backup…', edit: status.key }).catch(() => {});
      const meta = await YT.getVideoInfo(url);
      const title = String(meta.title || 'YouTube video').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
      const outputPath = path.join(__dirname, '..', 'lib', 'ErrorMedia', 'video', `mani-backup_${randomUUID()}.mp4`);
      ytFile = { path: outputPath, meta };
      await YT.download(url, outputPath, false);
      const media = asDocument
        ? { document: { url: outputPath }, mimetype: 'video/mp4', fileName: `${title}.mp4`, caption: title }
        : { video: { url: outputPath }, mimetype: 'video/mp4', fileName: `${title}.mp4`, caption: title };
      await conn.sendMessage(jid, media, { quoted: mek });
    }
  } finally {
    if (localFile?.path) await fs.unlink(localFile.path).catch(() => {});
    if (ytFile?.path) await fs.unlink(ytFile.path).catch(() => {});
  }
}

waqar({
  pattern: 'video',
  alias: ['yt', 'ytv', 'ytdl', 'video3', 'video2', 'video4'],
  desc: 'Download a YouTube video by link or search phrase',
  category: 'download',
  react: '🌸',
  filename: __filename,
}, async (conn, mek, _m, { args, reply }) => {
  const query = Array.isArray(args) ? args.join(' ').trim() : '';
  if (!query) return reply('Usage: .video <YouTube link or search phrase>');
  try {
    await sendVideo(conn, mek, query, false);
  } catch (error) {
    console.error('[Video] Error:', error.stack || error.message);
    return reply(`Video download failed: ${error.message}`);
  }
});

waqar({
  pattern: 'videodoc',
  alias: ['vdoc', 'docvideo'],
  desc: 'Download a YouTube video as a document',
  category: 'download',
  react: '🌸',
  filename: __filename,
}, async (conn, mek, _m, { args, reply }) => {
  const query = Array.isArray(args) ? args.join(' ').trim() : '';
  if (!query) return reply('Usage: .videodoc <YouTube link or search phrase>');
  try {
    await sendVideo(conn, mek, query, true);
  } catch (error) {
    console.error('[Video document] Error:', error.stack || error.message);
    return reply(`Video download failed: ${error.message}`);
  }
});
