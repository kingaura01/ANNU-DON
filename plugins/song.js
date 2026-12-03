'use strict';

const { waqar } = require('../waqar');
const { runYt, YT } = require('../lib/yt');
const {
  getYouTubeAudio,
  getAllMedia,
  pickAudio,
  downloadToTemp,
  titleOf,
} = require('../lib/mani-mode-media');
const fs = require('node:fs/promises');

function audioMime(file) {
  if (file.mimetype && file.mimetype.startsWith('audio/')) return file.mimetype;
  return ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', opus: 'audio/ogg' })[file.extension] || 'audio/mp4';
}

waqar({
  pattern: 'play',
  alias: ['song', 'audio', 'mp3', 'gana', 'ytmp3', 'ytaudio', 'playaudio', 'music', 'melody', 'ytmp3api', 'bjytmp3'],
  desc: 'Play or download YouTube audio',
  category: 'download',
  react: '🎵',
  filename: __filename,
}, async (conn, mek, _m, { text, reply }) => {
  const query = String(text || '').trim();
  if (!query) return reply('Usage: .play <YouTube link or search phrase>');

  let localFile;
  let lastError;
  try {
    const candidates = /^https?:\/\//i.test(query)
      ? [{ url: YT.cleanUrl(query) }]
      : await YT.searchCandidates(query, 5);
    if (!candidates.length) throw new Error('No YouTube result found for that search.');

    for (const candidate of candidates) {
      const providers = [
        {
          name: 'Mani Mode /api/ytmp3',
          fetch: () => getYouTubeAudio(candidate.url),
          select: pickAudio,
        },
        {
          name: 'Mani Mode /api/allmedia backup',
          fetch: () => getAllMedia(candidate.url),
          select: pickAudio,
        },
      ];

      for (const provider of providers) {
        try {
          const data = await provider.fetch();
          const audio = provider.select(data);
          if (!audio?.url) throw new Error('The API returned no downloadable audio.');
          localFile = await downloadToTemp(audio.url, audio.ext || 'm4a');
          const title = titleOf(data, candidate.title || query);
          await conn.sendMessage(mek.key.remoteJid, {
            audio: { url: localFile.path },
            mimetype: audioMime(localFile),
            fileName: `${title}.${localFile.extension}`,
          }, { quoted: mek });
          return;
        } catch (error) {
          lastError = error;
          console.warn(`[Play] ${provider.name} failed for ${candidate.url}: ${error.message}`);
          if (localFile?.path) await fs.unlink(localFile.path).catch(() => {});
          localFile = null;
        }
      }
    }

    console.warn(`[Play] Mani Mode endpoints unavailable; trying local yt-dlp: ${lastError?.message || 'unknown error'}`);
    for (const candidate of candidates) {
      try {
        await runYt(conn, mek, candidate.url || query, 'mp3', { silent: true, throwOnError: true });
        return;
      } catch (error) {
        lastError = error;
        console.warn(`[Play] yt-dlp failed for ${candidate.url}: ${error.message}`);
      }
    }
    throw lastError || new Error('All YouTube audio download methods failed.');
  } catch (error) {
    console.error('[Play] Error:', error.stack || error.message);
    const message = /sign in to confirm you.?re not a bot|sign in to confirm your age|age-restricted|confirm your age/i.test(error.message)
      ? 'YouTube is temporarily blocking this server. Try another song, or configure YT_DLP_COOKIES_FILE on the bot server.'
      : `Audio download failed: ${error.message}`;
    await reply(message);
  } finally {
    if (localFile?.path) await fs.unlink(localFile.path).catch(() => {});
  }
});
