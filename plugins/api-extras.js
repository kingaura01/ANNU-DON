'use strict';

const { waqar } = require('../waqar');
const axios = require('axios');

const TIMEOUT_MS = 15000;
const clean = (value, max = 300) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

waqar({
    pattern: 'appmusic',
    alias: ['applemusic', 'itunessearch'],
    desc: 'Search public Apple Music/iTunes track metadata',
    category: 'api',
    react: '🎵',
    filename: __filename
}, async (_conn, _mek, _m, { reply, q }) => {
    const term = clean(q, 100);
    if (!term) return reply('Usage: .appmusic <song or artist>\nExample: .appmusic Blinding Lights');
    try {
        const { data } = await axios.get('https://itunes.apple.com/search', {
            params: { term, entity: 'song', media: 'music', limit: 5 },
            timeout: TIMEOUT_MS,
            headers: { Accept: 'application/json' }
        });
        const tracks = Array.isArray(data?.results) ? data.results : [];
        if (!tracks.length) return reply(`No Apple Music results found for: ${term}`);
        const lines = tracks.slice(0, 5).map((track, index) => {
            const title = clean(track.trackName, 120) || 'Untitled';
            const artist = clean(track.artistName, 100) || 'Unknown artist';
            const album = clean(track.collectionName, 100);
            const url = /^https:\/\/music\.apple\.com\//i.test(track.trackViewUrl || '') ? track.trackViewUrl : '';
            return `${index + 1}. *${title}* — ${artist}${album ? `\n   Album: ${album}` : ''}${url ? `\n   ${url}` : ''}`;
        });
        return reply(`🎵 *Apple Music results for:* ${term}\n\n${lines.join('\n\n')}`);
    } catch (error) {
        console.error('[appmusic] API error:', error.message);
        return reply('Apple Music search is temporarily unavailable. Please try again later.');
    }
});

waqar({
    pattern: 'websearch',
    alias: ['web', 'searchweb'],
    desc: 'Get a public web instant answer and related links',
    category: 'api',
    react: '🔎',
    filename: __filename
}, async (_conn, _mek, _m, { reply, q }) => {
    const query = clean(q, 180);
    if (!query) return reply('Usage: .websearch <query>\nExample: .websearch Node.js documentation');
    try {
        const { data } = await axios.get('https://api.duckduckgo.com/', {
            params: { q: query, format: 'json', no_html: 1, no_redirect: 1 },
            timeout: TIMEOUT_MS,
            headers: { 'User-Agent': 'ANNU-DON/1.0', Accept: 'application/json' }
        });
        const topics = Array.isArray(data?.RelatedTopics) ? data.RelatedTopics.flatMap(item => Array.isArray(item.Topics) ? item.Topics : [item]) : [];
        const links = topics.filter(item => item?.Text && item?.FirstURL).slice(0, 4);
        const abstract = clean(data?.AbstractText, 900);
        if (!abstract && !links.length && !data?.Answer) return reply(`No instant answer is available for: ${query}`);
        const lines = links.map((item, index) => `${index + 1}. ${clean(item.Text, 240)}\n${item.FirstURL}`);
        return reply(`🔎 *Web answer for:* ${query}\n\n${data?.Answer ? `*Answer:* ${clean(data.Answer, 500)}\n\n` : ''}${abstract ? `${abstract}${data.AbstractURL ? `\n${data.AbstractURL}` : ''}\n\n` : ''}${lines.length ? `*Related links:*\n${lines.join('\n\n')}` : ''}`.trim());
    } catch (error) {
        console.error('[websearch] API error:', error.message);
        return reply('Web search is temporarily unavailable. Please try again later.');
    }
});

waqar({
    pattern: 'ytmeta',
    alias: ['youtubeinfo', 'ytinfo'],
    desc: 'Show public metadata for a YouTube video link',
    category: 'api',
    react: '▶️',
    filename: __filename
}, async (_conn, _mek, _m, { reply, q }) => {
    const input = clean(q, 500);
    if (!input) return reply('Usage: .ytmeta <YouTube URL>');
    try {
        const videoUrl = new URL(input);
        const host = videoUrl.hostname.toLowerCase().replace(/^www\./, '');
        if (!['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host) || videoUrl.protocol !== 'https:') {
            return reply('Please provide a valid HTTPS YouTube or youtu.be video URL.');
        }
        const { data } = await axios.get('https://www.youtube.com/oembed', {
            params: { url: videoUrl.toString(), format: 'json' },
            timeout: TIMEOUT_MS,
            headers: { Accept: 'application/json' }
        });
        const title = clean(data?.title, 180);
        const author = clean(data?.author_name, 120);
        const safeUrl = /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(data?.author_url || '') ? data.author_url : '';
        if (!title) return reply('YouTube did not return public metadata for that link.');
        return reply(`▶️ *YouTube video info*\n\n*Title:* ${title}\n*Channel:* ${author || 'Unknown'}${safeUrl ? `\n*Channel link:* ${safeUrl}` : ''}\n*Video:* ${videoUrl.toString()}`);
    } catch (error) {
        console.error('[ytmeta] API error:', error.message);
        if (error instanceof TypeError) return reply('Please provide a valid HTTPS YouTube video URL.');
        return reply('Could not retrieve YouTube metadata. Check the URL or try again later.');
    }
});

waqar({
    pattern: 'api-menu',
    alias: ['apilist'],
    desc: 'List the added public API commands',
    category: 'menu',
    react: '🧩',
    filename: __filename
}, async (_conn, _mek, _m, { reply }) => reply(
    '🧩 *Public API commands*\n\n' +
    '• .appmusic <song/artist> — Apple Music search\n' +
    '• .websearch <query> — Web search\n' +
    '• .ytmeta <YouTube URL> — Public video metadata\n\n' +
    'Existing related commands: .spotify, .lyrics, .play, .video, .movie'
));
