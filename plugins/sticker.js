'use strict';

// 🌸 ANNU-DON — Simple Sticker Maker (.sticker)
// Photo/video par reply karke .sticker likhein — sticker tayyar.
// Har sticker par pack name "DM FOR PAID PUBG EDITZ" aur publisher
// "923235605702" default likha aata hai.
// Custom chahiye to: .sticker Pack Name|Author

const { downloadContentFromMessage, downloadMediaMessage } = require('@whiskeysockets/baileys');
const { randomBytes } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
const { waqar } = require('../waqar');

const execFileAsync = promisify(execFile);
const runFfmpeg = (args) => execFileAsync(ffmpegInstaller.path, args);

const DEFAULT_PACK = 'DM FOR PAID PUBG EDITZ';
const DEFAULT_AUTHOR = '923235605702';
const MAX_VIDEO_SECONDS = 10;

function buildExifPayload(packname, author) {
    const json = { 'sticker-pack-id': 'com.annudon.sticker', 'sticker-pack-name': String(packname ?? ''), 'sticker-pack-publisher': String(author ?? ''), emojis: ['🎨'] };
    const exifAttr = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8');
    const exif = Buffer.concat([exifAttr, jsonBuff]);
    exif.writeUIntLE(jsonBuff.length, 14, 4);
    return exif;
}

function injectExifRiffFallback(webpBuffer, exifData) {
    if (!Buffer.isBuffer(webpBuffer) || webpBuffer.length < 16 || webpBuffer.toString('ascii', 0, 4) !== 'RIFF' || webpBuffer.toString('ascii', 8, 12) !== 'WEBP') return webpBuffer;
    const chunks = [];
    let offset = 12, hasVp8x = false, isAnim = false;
    while (offset + 8 <= webpBuffer.length) {
        const id = webpBuffer.toString('ascii', offset, offset + 4);
        const size = webpBuffer.readUInt32LE(offset + 4);
        const padded = size + (size % 2);
        const end = Math.min(webpBuffer.length, offset + 8 + padded);
        const rawChunk = Buffer.from(webpBuffer.subarray(offset, end));
        if (id === 'VP8X') hasVp8x = true;
        if (id === 'ANIM' || id === 'ANMF') isAnim = true;
        if (id !== 'EXIF') chunks.push({ id, rawChunk });
        offset = end;
    }
    if (!hasVp8x) {
        const vp8x = Buffer.alloc(18);
        vp8x.write('VP8X', 0, 4, 'ascii'); vp8x.writeUInt32LE(10, 4); vp8x[8] = 0x18;
        vp8x.writeUIntLE(511, 12, 3); vp8x.writeUIntLE(511, 15, 3);
        chunks.unshift({ id: 'VP8X', rawChunk: vp8x });
    } else {
        const e = chunks.find(c => c.id === 'VP8X');
        if (e && e.rawChunk.length >= 18) { e.rawChunk[8] |= 0x08; if (isAnim) e.rawChunk[8] |= 0x02; }
    }
    const padByte = exifData.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
    const exifHeader = Buffer.alloc(8); exifHeader.write('EXIF', 0, 4, 'ascii'); exifHeader.writeUInt32LE(exifData.length, 4);
    chunks.push({ id: 'EXIF', rawChunk: Buffer.concat([exifHeader, exifData, padByte]) });
    const body = Buffer.concat(chunks.map(c => c.rawChunk));
    const header = Buffer.alloc(12); header.write('RIFF', 0, 4, 'ascii'); header.writeUInt32LE(body.length + 4, 4); header.write('WEBP', 8, 4, 'ascii');
    return Buffer.concat([header, body]);
}

async function addStickerExif(webpBuffer, packname, author) {
    const exifData = buildExifPayload(packname, author);
    try {
        const webpMod = await import('node-webpmux');
        const WebpImage = webpMod.default?.Image || webpMod.Image || webpMod.default;
        if (WebpImage) { const img = new WebpImage(); await img.load(webpBuffer); img.exif = exifData; return await img.save(null); }
    } catch {}
    return injectExifRiffFallback(webpBuffer, exifData);
}

async function imageBufferToWebp(buffer) {
    try {
        const sharp = (await import('sharp')).default;
        return await sharp(buffer, { animated: true }).rotate().resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 82 }).toBuffer();
    } catch {
        const tmpId = randomBytes(6).toString('hex');
        const inPath = path.join(os.tmpdir(), `stk_img_${tmpId}.jpg`);
        const outPath = path.join(os.tmpdir(), `stk_img_out_${tmpId}.webp`);
        try {
            await fs.writeFile(inPath, buffer);
            await runFfmpeg(['-y', '-i', inPath, '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '80', '-an', outPath]);
            return await fs.readFile(outPath);
        } finally { await fs.unlink(inPath).catch(() => {}); await fs.unlink(outPath).catch(() => {}); }
    }
}

async function videoBufferToAnimatedWebp(buffer) {
    const tmpId = randomBytes(6).toString('hex');
    const inPath = path.join(os.tmpdir(), `stk_vid_${tmpId}.mp4`);
    const outPath = path.join(os.tmpdir(), `stk_out_${tmpId}.webp`);
    const encodeAttempt = async (fps, qv) => {
        await runFfmpeg(['-y', '-i', inPath, '-t', String(MAX_VIDEO_SECONDS), '-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`, '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '6', '-q:v', String(qv), '-loop', '0', '-preset', 'picture', '-an', '-vsync', '0', outPath]);
        return await fs.readFile(outPath);
    };
    try {
        await fs.writeFile(inPath, buffer);
        let webp = null;
        for (const [fps, qv] of [[10, 50], [8, 36], [6, 24], [5, 16]]) {
            webp = await encodeAttempt(fps, qv);
            if (webp.length <= 880 * 1024) break;
        }
        return webp;
    } finally { await fs.unlink(inPath).catch(() => {}); await fs.unlink(outPath).catch(() => {}); }
}

async function buildStickerWithExif(buffer, kind, packname = DEFAULT_PACK, author = DEFAULT_AUTHOR) {
    let rawWebp = buffer;
    if (kind === 'video') rawWebp = await videoBufferToAnimatedWebp(buffer);
    else if (kind === 'image') rawWebp = await imageBufferToWebp(buffer);
    return await addStickerExif(rawWebp, packname, author);
}

waqar({
    pattern: 'sticker',
    alias: ['s', 'stiker'],
    desc: '🎨 Photo/video se sticker banayein (pack: DM FOR PAID PUBG EDITZ)',
    category: 'sticker',
    react: '🎨',
    filename: __filename
}, async (conn, mek, m, { from, reply, isReply, quoted, repliedType, text }) => {
    try {
        // ── Media dhoondein: reply wali ya apni bheji hui ──
        let kind = null;
        let seconds = 0;
        let buffer = null;

        if (isReply && quoted) {
            const qmsg = quoted.msg || quoted;
            const mime = String(qmsg?.mimetype || '').toLowerCase();
            if (repliedType === 'video' || /video/.test(mime)) kind = 'video';
            else if (repliedType === 'image' || /image/.test(mime)) kind = 'image';
            else if (repliedType === 'sticker' || /webp/.test(mime)) kind = 'webp';
            seconds = Number(qmsg?.seconds || 0);

            if (kind) {
                if (typeof quoted.download === 'function') { try { buffer = await quoted.download(); } catch {} }
                if ((!buffer || !buffer.length) && mek.quoted && typeof mek.quoted.download === 'function') { try { buffer = await mek.quoted.download(); } catch {} }
                if ((!buffer || !buffer.length) && qmsg && (qmsg.mediaKey || qmsg.url || qmsg.directPath)) {
                    try {
                        const stream = await downloadContentFromMessage(qmsg, kind === 'webp' ? 'sticker' : kind);
                        const chunks = [];
                        for await (const chunk of stream) chunks.push(chunk);
                        buffer = Buffer.concat(chunks);
                    } catch {}
                }
            }
        }

        if (!kind) {
            const own = mek.message || {};
            const ownType = own.imageMessage ? 'image' : own.videoMessage ? 'video' : null;
            if (ownType) {
                kind = ownType;
                seconds = Number(own.videoMessage?.seconds || 0);
                try {
                    buffer = await downloadMediaMessage(mek, 'buffer', {}, { logger: { info: () => {}, error: () => {}, warn: () => {} }, reuploadRequest: conn.updateMediaMessage });
                } catch {}
            }
        }

        if (!kind) {
            return reply(`🎨 Photo ya video par reply karke *.sticker* likhein — sticker ban jayega.\nExample: photo par reply → .sticker`);
        }
        if (kind === 'video' && seconds > MAX_VIDEO_SECONDS) {
            return reply(`⚠️ Video lambi hai — sticker ke liye max *${MAX_VIDEO_SECONDS} seconds* ki video bhejein.`);
        }
        if (!buffer || !buffer.length) {
            return reply(`❌ Media download nahi ho saki — dobara try karein.`);
        }

        // ── Custom pack/author (optional): .sticker Pack|Author ──
        let packname = DEFAULT_PACK;
        let author = DEFAULT_AUTHOR;
        const rawText = String(text || '').trim();
        if (rawText) {
            const [p, a] = rawText.split('|').map(s => s.trim());
            if (p) packname = p;
            if (a) author = a;
        }

        await conn.sendMessage(from, { react: { text: '🎨', key: mek.key } }).catch(() => {});
        const stickerBuffer = await buildStickerWithExif(buffer, kind, packname, author);
        await conn.sendMessage(from, { sticker: stickerBuffer }, { quoted: mek });
        await conn.sendMessage(from, { react: { text: '✅', key: mek.key } }).catch(() => {});
    } catch (error) {
        console.error('Sticker error:', error);
        reply(`❌ Sticker nahi ban saka: ${error.message}`);
    }
});

module.exports = { buildStickerWithExif, DEFAULT_PACK, DEFAULT_AUTHOR };
