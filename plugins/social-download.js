// ============================================
// 🌸 DOWNLOAD COMMANDS - 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// 👑 Developer: 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// 💖 Boys Power Mode: ON
// ============================================

const { waqar } = require('../waqar');
const axios = require('axios');
const { fakevCard } = require('../lib/fakevCard');
const {
    getAllMedia,
    getTikTokVideo,
    getFacebookVideoFile,
    pickVideo,
    pickImage,
    pickAllMedia,
    downloadToTemp,
    titleOf
} = require('../lib/mani-mode-media');
const fs = require('node:fs/promises');
require('../config');

// ============================================
// 📌 API
// ============================================
const API_URL = 'https://arslan-apis.zone.id/download/mfire';

async function downloadFromMani(url, preference = 'video', specific = null) {
    const mediaLink = /^https?:\/\//i.test(String(url).trim()) ? String(url).trim() : `https://${String(url).trim()}`;
    const providers = [];
    if (specific) providers.push(specific);
    providers.push({
        name: '/api/allmedia backup',
        fetch: () => getAllMedia(mediaLink),
        select: data => pickAllMedia(data, preference)
    });

    let lastError;
    for (const provider of providers) {
        try {
            const data = await provider.fetch();
            const media = provider.select(data);
            if (!media?.url) throw new Error('No downloadable media URL was returned.');
            const file = await downloadToTemp(media.url, media.ext || 'mp4');
            return { ...file, title: titleOf(data, media.type || 'Media'), type: media.type || preference };
        } catch (error) {
            lastError = error;
            console.warn(`[ANNU-DON] ${provider.name} failed: ${error.message}`);
        }
    }
    throw lastError || new Error('ANNU-DON could not find downloadable media.');
}

async function sendManiMedia(conn, mek, url, label, preference = 'video', specific = null) {
    let file;
    try {
        file = await downloadFromMani(url, preference, specific);
        const caption = `🌸 *${label}*\n\n${file.title}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`;
        const fallbackMime = file.type === 'audio'
            ? ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', opus: 'audio/ogg; codecs=opus', aac: 'audio/aac' })[file.extension] || 'audio/mp4'
            : file.type === 'image'
                ? ({ png: 'image/png', webp: 'image/webp', gif: 'image/gif' })[file.extension] || 'image/jpeg'
                : ({ webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska' })[file.extension] || 'video/mp4';
        const mimetype = file.mimetype && !file.mimetype.includes('octet-stream') ? file.mimetype : fallbackMime;
        const payload = file.type === 'audio'
            ? { audio: { url: file.path }, mimetype, fileName: `${file.title}.${file.extension}`, caption }
            : file.type === 'image'
                ? { image: { url: file.path }, caption }
                : { video: { url: file.path }, mimetype, fileName: `${file.title}.${file.extension}`, caption };
        await conn.sendMessage(mek.key.remoteJid, payload, { quoted: fakevCard });
        return file.title;
    } finally {
        if (file?.path) await fs.unlink(file.path).catch(() => {});
    }
}

// Facebook videos need the audio-safe path: the generic picker used to
// grab a video-only DASH rendition, so users received a SILENT video.
// getFacebookVideoFile prefers the muxed rendition (probed) or merges
// the separate audio stream with ffmpeg, and throws instead of ever
// sending a mute file.
async function sendFacebookVideo(conn, mek, url) {
    const file = await getFacebookVideoFile(url);
    try {
        const caption = `🌸 *Facebook Video*\n\n${file.title}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`;
        await conn.sendMessage(mek.key.remoteJid, {
            video: { url: file.path },
            mimetype: file.mimetype || 'video/mp4',
            fileName: `${file.title}.mp4`,
            caption
        }, { quoted: fakevCard });
        return file.title;
    } finally {
        await fs.unlink(file.path).catch(() => {});
        for (const extra of file.temps || []) await fs.unlink(extra).catch(() => {});
    }
}

// ============================================
// 📘 FACEBOOK VIDEO DOWNLOAD
// ============================================
waqar({
    pattern: 'fb',
    alias: ['facebook', 'fbdl'],
    desc: 'Download a public Facebook video',
    category: 'download',
    react: '🌸',
    filename: __filename
}, async (conn, mek, m, { from, q, reply }) => {
    const url = q || m.quoted?.text || '';
    if (!/^(https?:\/\/)?(www\.)?(facebook\.com|fb\.watch)\//i.test(url)) {
        return reply('🌸 Please provide a valid public Facebook video link.\nExample: .fb https://facebook.com/...');
    }

    try {
        await conn.sendMessage(from, { react: { text: '⏳', key: mek.key } }).catch(() => {});
        await sendFacebookVideo(conn, mek, url);
        await conn.sendMessage(from, { react: { text: '✅', key: mek.key } }).catch(() => {});
    } catch (error) {
        console.error('[Facebook download] Error:', error.stack || error.message);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } }).catch(() => {});
        return reply(`🌸 Facebook download failed: ${error.message}`);
    }
});

// ============================================
// 📥 IGDL - MAIN DOWNLOADER
// ============================================
waqar({
    pattern: "igdl",
    alias: ["instagram", "insta", "ig"],
    desc: "🌸 Download Instagram videos/reels",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, q, reply }) => {
    try {
        const url = q || m.quoted?.text;
        if (!url || !url.includes("instagram.com")) {
            return reply("🌸 Please provide/reply to an Instagram link 💕");
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });
        await sendManiMedia(conn, mek, url, 'Instagram Downloader');
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 IGDL Error:', error);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
        reply("🌸 Download failed. Try again later. 💕");
    }
});

// ============================================
// 📥 IGDL4 - ALTERNATIVE API
// ============================================
waqar({
    pattern: "igdl4",
    alias: ["instagram4", "insta4", "ig4", "igvideo4"],
    desc: "🌸 Download Instagram videos (Alternative API)",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        const igUrl = args[0] || m.quoted?.text;
        if (!igUrl || !igUrl.includes("instagram.com")) {
            return reply('🌸 Please provide a valid Instagram URL.\nExample: .igdl4 https://instagram.com/... 💕');
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });
        await sendManiMedia(conn, mek, igUrl, 'Instagram Downloader');
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 IGDL4 Error:', error);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
        reply('🌸 API failed. Try .igdl for primary download. 💕');
    }
});

// ============================================
// 📥 IGDL2 - API V5
// ============================================
waqar({
    pattern: "igdl2",
    alias: ["instagram2", "ig2", "instadl2"],
    desc: "🌸 Download Instagram videos (API v5)",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        const igUrl = args[0] || m.quoted?.text;
        if (!igUrl || !igUrl.includes("instagram.com")) {
            return reply('🌸 Please provide a valid Instagram URL.\n\nExample: .igdl2 https://instagram.com/reel/... 💕');
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });
        await sendManiMedia(conn, mek, igUrl, 'Instagram Reel Downloader');
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 IGDL2 Error:', error);
        reply('🌸 Failed to download the Instagram video. Please try again later. 💕');
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
    }
});

// ============================================
// 📥 IG3 - SIMPLE DOWNLOADER
// ============================================
waqar({
    pattern: "ig3",
    alias: ["insta3", "instagram3"],
    desc: "🌸 Download Instagram video (Simple)",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, q, reply }) => {
    try {
        if (!q) return reply("🌸 Please provide an Instagram video link. 💕");
        if (!q.includes("instagram.com")) return reply("🌸 Invalid Instagram link. 💕");

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });

        reply("🌸 Downloading video, please wait... 💕");
        await sendManiMedia(conn, mek, q, 'Instagram Downloader');
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (e) {
        console.error("🌸 IG3 Error:", e);
        reply(`🌸 Error: ${e.message} 💕`);
    }
});
// ============================================
// 🎵 TIKTOK DOWNLOAD - CONFIRMED WORKING API
// ============================================
waqar({
    pattern: "tiktok",
    alias: ["ttdl", "tiktokdl", "tt"],
    desc: "🌸 Download TikTok videos",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        const tiktokUrl = args[0] || m.quoted?.text;
        if (!tiktokUrl || !/^(https?:\/\/)?(www\.)?(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(tiktokUrl)) {
            return reply('🌸 Please provide a valid TikTok video URL.\nExample: .tiktok https://www.tiktok.com/@user/video/123 💕');
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });

        const normalizedUrl = /^https?:\/\//i.test(tiktokUrl) ? tiktokUrl : `https://${tiktokUrl}`;
        await sendManiMedia(conn, mek, normalizedUrl, 'TikTok Downloader', 'video', {
            name: '/api/ttdl',
            fetch: () => getTikTokVideo(normalizedUrl),
            select: data => pickVideo(data) || pickImage(data)
        });

        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });
    } catch (error) {
        console.error('🌸 TikTok Error:', error.response?.data || error.message || error);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
        reply('🌸 TikTok downloader temporarily unavailable. Please try again later. 💕');
    }
});

waqar({
    pattern: 'alldl',
    alias: ['universaldl', 'mani-dl'],
    desc: 'Download supported media links through ANNU-DON all-in-one API',
    category: 'download',
    react: '⬇️',
    filename: __filename
}, async (conn, mek, m, { from, args, q, reply }) => {
    const url = (args?.[0] || q || m.quoted?.text || '').trim();
    if (!/^https?:\/\//i.test(url)) {
        return reply('Usage: .alldl <public media URL>\nSupports public video/audio/image links that ANNU-DON API can access.');
    }
    try {
        await conn.sendMessage(from, { react: { text: '⏳', key: mek.key } }).catch(() => {});
        await sendManiMedia(conn, mek, url, 'All-in-one Downloader');
        await conn.sendMessage(from, { react: { text: '✅', key: mek.key } }).catch(() => {});
    } catch (error) {
        console.error('[All-in-one download] Error:', error.stack || error.message);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } }).catch(() => {});
        return reply(`🌸 All-in-one download failed: ${error.message}`);
    }
});

// ============================================
// 📦 MEDIAFIRE2 - MAIN DOWNLOADER
// ============================================
waqar({
    pattern: "mediafire2",
    alias: ["mfire2", "mfdownload2"],
    desc: "🌸 Download files from MediaFire",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        const mediafireUrl = args[0] || m.quoted?.text;
        if (!mediafireUrl || !mediafireUrl.includes("mediafire.com")) {
            return reply('🌸 Please provide a valid MediaFire URL.\nExample: .mediafire2 https://mediafire.com/... 💕');
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });

        const apiUrl = `https://velyn.vercel.app/api/downloader/mediafire?url=${encodeURIComponent(mediafireUrl)}`;
        const response = await axios.get(apiUrl);

        if (!response.data || !response.data.status || !response.data.data) {
            return reply('🌸 Unable to fetch the file. Please check the URL and try again. 💕');
        }

        const { filename, size, mimetype, link } = response.data.data;

        await reply(`🌸 Downloading ${filename} (${size})... Please wait 💕`);

        const fileResponse = await axios.get(link, { responseType: 'arraybuffer' });
        if (!fileResponse.data) {
            return reply('🌸 Failed to download the file. Please try again later. 💕');
        }

        const fileBuffer = Buffer.from(fileResponse.data, 'binary');

        if (mimetype.startsWith('image')) {
            await conn.sendMessage(from, {
                image: fileBuffer,
                caption: `🌸 *File Details*\n\n🔖 *Name*: ${filename}\n📏 *Size*: ${size}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`,
                contextInfo: {
                    mentionedJid: [m.sender],
                    forwardingScore: 999,
                    isForwarded: true,
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: '120363433260974040@newsletter',
                        newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                        serverMessageId: 143
                    }
                }
            }, { quoted: fakevCard });
        } else if (mimetype.startsWith('video')) {
            await conn.sendMessage(from, {
                video: fileBuffer,
                caption: `🌸 *File Details*\n\n🔖 *Name*: ${filename}\n📏 *Size*: ${size}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 WRITRS & 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`,
                contextInfo: {
                    mentionedJid: [m.sender],
                    forwardingScore: 999,
                    isForwarded: true,
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: '120363433260974040@newsletter',
                        newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                        serverMessageId: 143
                    }
                }
            }, { quoted: fakevCard });
        } else {
            await conn.sendMessage(from, {
                document: fileBuffer,
                mimetype: mimetype,
                fileName: filename,
                caption: `🌸 *File Details*\n\n🔖 *Name*: ${filename}\n📏 *Size*: ${size}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`,
                contextInfo: {
                    mentionedJid: [m.sender],
                    forwardingScore: 999,
                    isForwarded: true,
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: '120363433260974040@newsletter',
                        newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                        serverMessageId: 143
                    }
                }
            }, { quoted: fakevCard });
        }

        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 MediaFire2 Error:', error);
        reply('🌸 Unable to download the file. Please try again later. 💕');
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
    }
});
// ============================================
// 📥 MEDIAFIRE DOWNLOAD COMMAND
// ============================================
waqar({
    pattern: "mediafire",
    alias: ["mfire", "media"],
    desc: "🌸 Download files from MediaFire",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, q, reply }) => {
    try {
        if (!q) {
            return reply('🌸 Please provide a MediaFire URL.\nExample: .mediafire https://www.mediafire.com/... 💕');
        }

        // ── Loading Reaction ──
        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });

        // ── API Call ──
        const apiUrl = `${API_URL}?url=${encodeURIComponent(q)}`;
        const response = await axios.get(apiUrl);

        // ── Check Response ──
        if (!response.data || !response.data.status) {
            return reply('🌸 Unable to fetch the file. Please try again later. 💕');
        }

        const { fileName, fileType, size, date, dl_link } = response.data.result;

        if (!dl_link) {
            return reply('🌸 No download link found. Please try again later. 💕');
        }

        // ── Downloading Message ──
        await reply(`🌸 Downloading ${fileName || 'file'}... 💕`);

        // ── Download File ──
        const fileResponse = await axios.get(dl_link, { responseType: 'arraybuffer' });
        if (!fileResponse.data) {
            return reply('🌸 Failed to download the file. Please try again later. 💕');
        }

        // ── Send to User ──
        await conn.sendMessage(from, {
            document: fileResponse.data,
            mimetype: fileType || 'application/octet-stream',
            fileName: fileName || 'mediafire_file',
            caption: `🌸 *File Details*\n\n📂 *Name*: ${fileName || 'N/A'}\n📦 *Size*: ${size || 'N/A'}\n📅 *Upload Date*: ${date || 'N/A'}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`,
            contextInfo: {
                mentionedJid: [m.sender],
                forwardingScore: 999,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '120363433260974040@newsletter',
                    newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                         serverMessageId: 143
                }
            }
        }, { quoted: fakevCard });

        // ── Send to Channel/Newsletter ──
        try {
            const channelText = `
╭────────────────────◇
│ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
│  ✿━━━━━━━━━━━━━━━✿
│ 📥 *MediaFire Download*
│ 📄 *File:* ${fileName || 'N/A'}
│ 📦 *Size:* ${size || 'N/A'}
│ 📅 *Date:* ${date || 'N/A'}
│ 🔗 *Source:* ${q}
╰────────────────────○
> 🦋⃟ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍🦋⃟‌💙
            `.trim();

            await conn.sendMessage('120363433260974040@newsletter', {
                text: channelText,
                contextInfo: {
                    forwardingScore: 999,
                    isForwarded: true
                }
            });

            await conn.sendMessage('120363433260974040@newsletter', {
                document: fileResponse.data,
                mimetype: fileType || 'application/octet-stream',
                fileName: fileName || 'mediafire_file',
                caption: `📥 ${fileName || 'N/A'} | ${size || 'N/A'}`
            });

            console.log('🌸 File sent to channel');
        } catch (channelError) {
            console.error('🌸 Channel send error:', channelError.message);
        }

        // ── Reaction ──
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 MediaFire Error:', error);
        reply('🌸 Unable to download the file. Please try again later. 💕');
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
    }
});
// ============================================
// 📦 APK DOWNLOAD
// ============================================
waqar({
    pattern: "apk",
    alias: ["modapk", "apkdownload"],
    desc: "🌸 Download APK files",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        const appName = args.join(" ");
        if (!appName) {
            return reply('🌸 Please provide an app name.\nExample: .apk whatsapp 💕');
        }

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });

        const apiUrl = `https://api.nexoracle.com/downloader/apk`;
        const params = {
            apikey: 'free_key@maher_apis',
            q: appName,
        };

        const response = await axios.get(apiUrl, { params });

        if (!response.data || response.data.status !== 200 || !response.data.result) {
            return reply('🌸 Unable to find the APK. Please try again later. 💕');
        }

        const { name, lastup, package, size, icon, dllink } = response.data.result;

        await conn.sendMessage(from, {
            image: { url: icon },
            caption: `🌸 Downloading ${name}... Please wait 💕`,
            contextInfo: {
                mentionedJid: [m.sender],
                forwardingScore: 999,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '120363433260974040@newsletter',
                    newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                    serverMessageId: 143
                }
            }
        }, { quoted: fakevCard });

        const apkResponse = await axios.get(dllink, { responseType: 'arraybuffer' });
        if (!apkResponse.data) {
            return reply('🌸 Failed to download the APK. Please try again later. 💕');
        }

        const apkBuffer = Buffer.from(apkResponse.data, 'binary');

        const message = `🌸 *APK Details*\n\n🔖 *Name*: ${name}\n📅 *Last Update*: ${lastup}\n📦 *Package*: ${package}\n📏 *Size*: ${size}\n\n👑 Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍`;

        await conn.sendMessage(from, {
            document: apkBuffer,
            mimetype: 'application/vnd.android.package-archive',
            fileName: `${name}.apk`,
            caption: message,
            contextInfo: {
                mentionedJid: [m.sender],
                forwardingScore: 999,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '120363433260974040@newsletter',
                    newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                    serverMessageId: 143
                }
            }
        }, { quoted: fakevCard });

        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (error) {
        console.error('🌸 APK Error:', error);
        reply('🌸 Unable to fetch APK details. Please try again later. 💕');
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
    }
});
waqar({
    pattern: "pindl",
    alias: ["pinterestdl", "pinterest", "pin", "pins", "pindownload"],
    desc: "🌸 Download media from Pinterest",
    category: "download",
    react: "🌸",
    filename: __filename
}, async (conn, mek, m, { from, args, reply }) => {
    try {
        if (args.length < 1) {
            return reply('🌸 Please provide the Pinterest URL to download from. 💕');
        }

        const pinterestUrl = args[0];

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } });
        await sendManiMedia(conn, mek, pinterestUrl, 'Pinterest Downloader');

        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } });

    } catch (e) {
        console.error("🌸 Pinterest Error:", e);
        await conn.sendMessage(from, { react: { text: '❌', key: mek.key } });
        reply(`🌸 Error: ${e.message} 💕`);
    }
});

console.log('𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 Download plugins loaded! 💖');
