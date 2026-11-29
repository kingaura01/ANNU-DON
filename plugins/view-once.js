// ============================================
// 🌸 VIEW ONCE PLUGIN - 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// Reliable image/video/audio retrieval + optional auto trigger
// ============================================

const { downloadContentFromMessage, downloadMediaMessage, normalizeMessageContent, jidNormalizedUser } = require('@whiskeysockets/baileys');
const { fakevCard } = require('../lib/fakevCard');
const { waqar } = require('../waqar');
const config = require('../settings');
const fs = require('fs');
const path = require('path');

const VIEW_ONCE_SETTINGS_FILE = path.join(__dirname, '../data/view-once-settings.json');

function loadViewOnceSettings() {
    try {
        if (!fs.existsSync(VIEW_ONCE_SETTINGS_FILE)) return;
        const saved = JSON.parse(fs.readFileSync(VIEW_ONCE_SETTINGS_FILE, 'utf8'));
        if (typeof saved.autoReply === 'boolean') config.AUTO_VIEW_ONCE = String(saved.autoReply);
        if (typeof saved.autoSave === 'boolean') config.AUTO_VIEW_ONCE_DOWNLOAD = String(saved.autoSave);
    } catch (error) {
        console.warn('[ViewOnce] Settings load skipped:', error.message);
    }
}

function saveViewOnceSettings() {
    try {
        fs.mkdirSync(path.dirname(VIEW_ONCE_SETTINGS_FILE), { recursive: true });
        fs.writeFileSync(VIEW_ONCE_SETTINGS_FILE, JSON.stringify({
            autoReply: config.AUTO_VIEW_ONCE === 'true',
            autoSave: config.AUTO_VIEW_ONCE_DOWNLOAD === 'true',
        }, null, 2));
    } catch (error) {
        console.warn('[ViewOnce] Settings save skipped:', error.message);
    }
}

loadViewOnceSettings();

const positiveKeywords = [
  '🌸', '💖', '✨', '🎀', '💕', '💝', '🌺', '🦋', '🫅', '💗',
  'nice', 'good', 'cute', 'beautiful', 'gorgeous', 'lovely', 'wow',
  'super', 'amazing', '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍', '😍', '🥰', '🌝', '🥵', '💋', '👍', '🌚', '😩'
];

function unwrapViewOnce(input) {
    let current = input?.message || input;
    let isViewOnce = false;
    for (let i = 0; i < 8 && current; i++) {
        if (current.ephemeralMessage?.message?.viewOnceMessage ||
            current.ephemeralMessage?.message?.viewOnceMessageV2 ||
            current.ephemeralMessage?.message?.viewOnceMessageV2Extension) {
            isViewOnce = true;
        }
        const viewOnce = current.viewOnceMessage || current.viewOnceMessageV2 ||
            current.viewOnceMessageV2Extension;
        if (viewOnce?.message) isViewOnce = true;
        const normalized = normalizeMessageContent(current);
        if (normalized && normalized !== current) {
            isViewOnce = isViewOnce || Boolean(viewOnce);
            current = normalized;
        }
        const nested = viewOnce?.message || current.ephemeralMessage?.message ||
            current.documentWithCaptionMessage?.message || current.message;
        if (!nested || nested === current) break;
        current = nested;
    }
    const media = current || {};
    if (media.imageMessage?.viewOnce || media.videoMessage?.viewOnce ||
        media.audioMessage?.viewOnce || media.documentMessage?.viewOnce) isViewOnce = true;
    return { content: current, isViewOnce };
}

function getMedia(content) {
    if (!content) return null;
    if (content.imageMessage) return { type: 'image', message: content.imageMessage };
    if (content.videoMessage) return { type: 'video', message: content.videoMessage };
    if (content.audioMessage) return { type: 'audio', message: content.audioMessage };
    if (content.documentMessage) return { type: 'document', message: content.documentMessage };
    if (content.mimetype) {
        const type = String(content.mimetype).split('/')[0];
        if (['image', 'video', 'audio', 'document'].includes(type)) return { type, message: content };
    }
    return null;
}

async function downloadMedia(media, quoted) {
    try {
        const stream = await downloadContentFromMessage(media.message, media.type);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (buffer.length) return buffer;
    } catch (error) {
        console.error('[ViewOnce] Direct download error:', error.message);
    }
    if (typeof quoted?.download === 'function') {
        try { return await quoted.download(); } catch (error) {
            console.error('[ViewOnce] Quoted download error:', error.message);
        }
    }
    return null;
}

function getQuotedSender(mek, quoted) {
    const message = mek?.message || {};
    const contextInfo = message.extendedTextMessage?.contextInfo ||
        message.imageMessage?.contextInfo ||
        message.videoMessage?.contextInfo ||
        message.audioMessage?.contextInfo ||
        message.documentMessage?.contextInfo;
    const quotedMessage = quoted?.msg || quoted;
    return contextInfo?.participant || quotedMessage?.key?.participant ||
        quotedMessage?.participant || quotedMessage?.sender || '';
}

function normalizeJid(jid) {
    return String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
}

function getBotPrivateJid(conn) {
    const candidates = [conn?.user?.id, conn?.authState?.creds?.me?.id];
    for (const candidate of candidates) {
        const rawId = String(candidate || '').trim();
        if (!rawId) continue;
        if (rawId.includes('@')) {
            const jid = jidNormalizedUser(rawId);
            if (jid?.endsWith('@s.whatsapp.net')) return jid;
        }
        const number = rawId.split(':')[0].replace(/[^0-9]/g, '');
        if (number) return `${number}@s.whatsapp.net`;
    }
    return '';
}

function isConnectedBot(conn, mek) {
    const botJid = getBotPrivateJid(conn);
    const sender = mek?.key?.participant || mek?.key?.remoteJid || '';
    return Boolean(botJid && (mek?.key?.fromMe || normalizeJid(sender) === normalizeJid(botJid)));
}

function formatBytes(bytes) {
    if (!bytes) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

async function handleViewOnce(conn, mek, m, context) {
    const { from, reply, quoted, sender } = context;
    try {
        const quotedMsg = quoted?.msg || quoted || mek?.quoted || mek?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (!quotedMsg) return reply('🌸 View-once message par reply karke `.vv` bhejein.');
        const { content, isViewOnce } = unwrapViewOnce(quotedMsg);
        if (!isViewOnce) return reply('🌸 Please reply to a view-once image, video or audio message.\n\nUse: .vv');

        const media = getMedia(content);
        if (!media || !['image', 'video', 'audio', 'document'].includes(media.type)) {
            return reply('🌸 Unsupported view-once media type. Image, video, audio or document required.');
        }

        let buffer = null;
        const fullQuoted = quoted?.message && quoted?.key ? quoted : null;
        if (fullQuoted) {
            try {
                buffer = await downloadMediaMessage(fullQuoted, 'buffer', {}, { reuploadRequest: conn.updateMediaMessage });
            } catch (error) {
                console.warn('[ViewOnce] Full quoted download failed:', error.message);
            }
        }
        if (!buffer?.length) buffer = await downloadMedia(media, quoted);
        if (!buffer || !buffer.length) return reply('❌ Media download nahi ho saki. View-once message ko dobara receive karke try karein.');

        const originalCaption = media.message.caption || '';
        const caption = `🌸 *View Once Retrieved*\n\n${originalCaption ? `📝 *Caption:* ${originalCaption}\n` : ''}📁 *Type:* ${media.type}\n📦 *Size:* ${formatBytes(buffer.length)}\n\n> *Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍*`;
        const contextInfo = {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
                newsletterJid: config.CHANNEL_JID || '120363433260974040@newsletter',
                newsletterName: '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍',
                serverMessageId: 143
            }
        };
        let outgoing;
        if (media.type === 'image') outgoing = { image: buffer, caption, mimetype: media.message.mimetype || 'image/jpeg', contextInfo };
        else if (media.type === 'video') outgoing = { video: buffer, caption, mimetype: media.message.mimetype || 'video/mp4', contextInfo };
        else if (media.type === 'audio') outgoing = { audio: buffer, mimetype: media.message.mimetype || 'audio/mpeg', ptt: Boolean(media.message.ptt) };
        else outgoing = { document: buffer, fileName: media.message.fileName || 'view-once-file', mimetype: media.message.mimetype || 'application/octet-stream', caption, contextInfo };
        const target = getBotPrivateJid(conn);
        if (!target) return reply('❌ Connected bot number is not available yet. Please retry after the bot reconnects.');
        
        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } }).catch(() => {});
        await conn.sendMessage(target, outgoing, { quoted: fakevCard });
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } }).catch(() => {});
    } catch (error) {
        console.error('[ViewOnce] Error:', error);
        return reply(`❌ View-once error: ${error.message}`);
    }
}

async function handleIncomingViewOnce(conn, mek, from) {
    // Auto-save is intentionally hard-enabled: every incoming View-Once item
    // is recovered without requiring `.vv` and sent only to the paired bot DM.
    if (mek?.key?.fromMe) return;
    const { content, isViewOnce } = unwrapViewOnce(mek?.message);
    if (!isViewOnce) return;

    const media = getMedia(content);
    if (!media || !['image', 'video', 'audio', 'document'].includes(media.type)) return;

    try {
        let buffer = null;
        try {
            buffer = await downloadMediaMessage(mek, 'buffer', {}, {
                reuploadRequest: conn.updateMediaMessage,
            });
        } catch (error) {
            console.warn('[ViewOnce] Full-message download failed, trying direct media:', error.message);
        }
        if (!buffer?.length) buffer = await downloadMedia(media, null);
        if (!buffer?.length) return console.warn('[ViewOnce] Auto-save received empty media.');

        const botPrivateJid = getBotPrivateJid(conn);
        if (!botPrivateJid) return console.warn('[ViewOnce] Auto-save skipped: connected bot JID unavailable.');
        const caption = `🌸 Auto-saved View Once\n📁 Type: ${media.type}\n📦 Size: ${formatBytes(buffer.length)}\n📍 Source: ${from}`;
        let outgoing;
        if (media.type === 'image') outgoing = { image: buffer, caption, mimetype: media.message.mimetype || 'image/jpeg' };
        else if (media.type === 'video') outgoing = { video: buffer, caption, mimetype: media.message.mimetype || 'video/mp4' };
        else if (media.type === 'audio') outgoing = { audio: buffer, mimetype: media.message.mimetype || 'audio/mpeg', ptt: Boolean(media.message.ptt), caption };
        else outgoing = { document: buffer, fileName: media.message.fileName || 'view-once-file', mimetype: media.message.mimetype || 'application/octet-stream', caption };
        console.log(`[ViewOnce] Auto-saving ${media.type} from ${from} to connected bot chat ${botPrivateJid}`);
        await conn.sendMessage(botPrivateJid, outgoing);
    } catch (error) {
        console.error('[ViewOnce] Auto-save error:', error.stack || error.message);
    }
}

// Automatic trigger without emoji: owner replying to a view-once message is enough.
waqar({ on: 'body' }, async (conn, mek, m, context) => {
    try {
        if ((context.isOwner !== true && context.isCreator !== true) || !context.isReply) return;
        if (config.AUTO_VIEW_ONCE !== 'true') return;
        const body = String(context.body || '').trim();
        if (!body || body.startsWith(config.PREFIX || '.')) return;
        if (!unwrapViewOnce(context.quoted?.msg || context.quoted).isViewOnce) return;
        await handleViewOnce(conn, mek, m, context);
    } catch (error) {
        console.error('[ViewOnce] Auto trigger error:', error.message);
    }
});

waqar({
    pattern: 'vv2', alias: ['sendvv', 'dmvv', 'saveto'],
    react: '💕', desc: 'Send view-once media to DM', category: 'owner', filename: __filename
}, async (conn, mek, m, context) => {
    if (context.isOwner !== true && context.isCreator !== true && !isConnectedBot(conn, mek)) return context.reply('🌸 Sirf connected pair bot number yeh command use kar sakta hai.');
    if (!context.isReply) return context.reply('🌸 View-once message par reply karke `.vv2` bhejein.');
    return handleViewOnce(conn, mek, m, context);
});

waqar({
    pattern: 'vvset', alias: ['autovv'], react: '👻', desc: 'Toggle automatic view-once retrieval', category: 'owner', filename: __filename
}, async (conn, mek, m, { reply, text, isOwner, isCreator }) => {
    if (isOwner !== true && isCreator !== true && !isConnectedBot(conn, mek)) return reply('🌸 Sirf connected pair bot number yeh setting change kar sakta hai.');
    const action = String(text || 'status').trim().toLowerCase();
    if (['save on', 'save enable', 'save true'].includes(action)) {
        config.AUTO_VIEW_ONCE_DOWNLOAD = 'true';
        saveViewOnceSettings();
        return reply('✅ Auto-save View Once ON\n📍 Destination: connected pair bot self-chat');
    } else if (['save off', 'save disable', 'save false'].includes(action)) {
        config.AUTO_VIEW_ONCE_DOWNLOAD = 'true';
        saveViewOnceSettings();
        return reply('✅ Auto-save View Once permanently ON\n📍 Destination: connected pair bot self-chat');
    }
    else if (action === 'save' || action === 'status') return reply(`👻 Reply Auto View Once: ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\n💾 Auto-save View Once: ON (hard-enabled)\n📍 Destination: connected pair bot self-chat\nUse: .vvset on/off for reply mode`);
    if (['on', 'enable', 'true'].includes(action)) config.AUTO_VIEW_ONCE = 'true';
    else if (['off', 'disable', 'false'].includes(action)) config.AUTO_VIEW_ONCE = 'false';
    else return reply(`👻 Reply Auto View Once: ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\n💾 Auto-save View Once: ${config.AUTO_VIEW_ONCE_DOWNLOAD === 'true' ? 'ON' : 'OFF'}\nUse: .vvset on/off or .vvset save on/off`);
    saveViewOnceSettings();
    return reply(`✅ Reply Auto View Once ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\n💾 Auto-save View Once ON (hard-enabled)\n📍 Destination: connected pair bot self-chat`);
});

waqar({
    pattern: 'vvkeywords', alias: ['vvlist', 'viewkeywords'], react: '📋', desc: 'Show view-once keywords', category: 'owner', filename: __filename
}, async (conn, mek, m, { reply, isOwner, isCreator }) => {
    if (isOwner !== true && isCreator !== true && !isConnectedBot(conn, mek)) return reply('🌸 Sirf connected pair bot number yeh command use kar sakta hai.');
    return reply(`📋 View-once keywords (${positiveKeywords.length}):\n${positiveKeywords.join(', ')}\n\nAuto mode: ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\nUse .vvset on/off`);
});

module.exports = { handleViewOnce, handleIncomingViewOnce, unwrapViewOnce, getBotPrivateJid };
