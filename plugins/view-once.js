// ============================================
// 🌸 VIEW ONCE PLUGIN - 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// Reliable image/video/audio retrieval + optional auto trigger
// ============================================

const { downloadContentFromMessage, downloadMediaMessage } = require('@whiskeysockets/baileys');
const { fakevCard } = require('../lib/fakevCard');
const { waqar } = require('../waqar');
const config = require('../settings');

const positiveKeywords = [
  '🌸', '💖', '✨', '🎀', '💕', '💝', '🌺', '🦋', '🫅', '💗',
  'nice', 'good', 'cute', 'beautiful', 'gorgeous', 'lovely', 'wow',
  'super', 'amazing', '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍', '😍', '🥰', '🌝', '🥵', '💋', '👍', '🌚', '😩'
];

function unwrapViewOnce(input) {
    // `quoted` can be the bot wrapper ({ message }) or raw quotedMessage.
    let current = input?.message || input;
    let isViewOnce = false;
    for (let i = 0; i < 8 && current; i++) {
        const wrapper = current.viewOnceMessage ||
            current.viewOnceMessageV2 ||
            current.viewOnceMessageV2Extension;
        if (wrapper?.message) {
            isViewOnce = true;
            current = wrapper.message;
            continue;
        }
        // View-once media is often nested inside an ephemeral message.
        if (current.ephemeralMessage?.message) {
            current = current.ephemeralMessage.message;
            continue;
        }
        if (current.documentWithCaptionMessage?.message) {
            current = current.documentWithCaptionMessage.message;
            continue;
        }
        break;
    }
    const media = current || {};
    if (media.imageMessage?.viewOnce || media.videoMessage?.viewOnce ||
        media.audioMessage?.viewOnce || media.documentMessage?.viewOnce) {
        isViewOnce = true;
    }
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

async function downloadMedia(media, quoted, errors) {
    try {
        const stream = await downloadContentFromMessage(media.message, media.type);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (buffer.length) return buffer;
        if (errors) errors.push('direct: empty buffer');
    } catch (error) {
        console.error('[ViewOnce] Direct download error:', error.message);
        if (errors) errors.push(`direct: ${error.message}`);
    }
    if (typeof quoted?.download === 'function') {
        try {
            const buffer = await quoted.download();
            if (buffer && buffer.length) return buffer;
            if (errors) errors.push('quoted: empty buffer');
        } catch (error) {
            console.error('[ViewOnce] Quoted download error:', error.message);
            if (errors) errors.push(`quoted: ${error.message}`);
        }
    }
    return null;
}

// The strongest source: the RAW original message the bot itself received,
// captured on arrival in conn.store.voRaw. Unlike the quoted copy, it still
// carries mediaKey/directPath, so a normal Baileys download works on it.
async function downloadFromRawOriginal(conn, stanzaId, errors) {
    try {
        const voRaw = conn && conn.store && conn.store.voRaw;
        if (!voRaw || typeof voRaw.get !== 'function' || !stanzaId) {
            if (errors) errors.push('raw: no captured original available');
            return null;
        }
        let rawMsg = voRaw.get(stanzaId) || null;
        if (!rawMsg) {
            for (const entry of voRaw.values()) {
                if (entry && entry.key && entry.key.id === stanzaId) { rawMsg = entry; break; }
            }
        }
        if (!rawMsg || !rawMsg.message) {
            if (errors) errors.push('raw: asal message capture nahi hui (bot ko wo message mila hi nahi)');
            return null;
        }
        const silentLogger = { level: 'silent', info() {}, warn() {}, error() {}, debug() {}, trace() {}, child() { return this; } };
        const msgObj = { key: rawMsg.key, message: rawMsg.message };
        const attempt = downloadMediaMessage(msgObj, 'buffer', {}, {
            logger: silentLogger,
            reuploadRequest: conn.updateMediaMessage
        });
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('raw download timed out')), 45000));
        const buffer = await Promise.race([attempt, timeout]);
        if (buffer && buffer.length) return buffer;
        if (errors) errors.push('raw: empty buffer');
        return null;
    } catch (error) {
        console.error('[ViewOnce] Raw-original download error:', error && error.stack ? error.stack : error);
        if (errors) errors.push(`raw: ${error.message}`);
        return null;
    }
}

// RAZA-style media retry: build a message object from the QUOTED copy's own
// key (chat, stanza id, original sender), ask the sender's phone to
// re-upload via updateMediaMessage (which fills url/directPath back into
// the message object), then download straight from that same object.
async function downloadViaRetry(conn, mek, context, quoted, errors) {
    try {
        if (!conn || typeof conn.updateMediaMessage !== 'function') {
            if (errors) errors.push('retry: not supported by this connection');
            return null;
        }
        const quotedMsg = quoted?.msg || quoted;
        const rawContent = quotedMsg?.message || quotedMsg;
        if (!rawContent) {
            if (errors) errors.push('retry: quoted content missing');
            return null;
        }
        const waMsg = {
            key: {
                remoteJid: (quotedMsg?.key?.remoteJid) || context.from,
                id: (quotedMsg?.key?.id) || getStanzaId(mek),
                fromMe: false,
                participant: getQuotedSender(mek, quoted) || undefined
            },
            message: rawContent
        };
        const reupload = conn.updateMediaMessage(waMsg);
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('RETRY_TIMEOUT')), 25000));
        await Promise.race([reupload, timeout]);
        const { content } = unwrapViewOnce(waMsg.message);
        const fresh = getMedia(content);
        if (!fresh || !(fresh.message.url || fresh.message.directPath)) {
            if (errors) errors.push('retry: re-upload ke baad bhi url nahi mila');
            return null;
        }
        const stream = await downloadContentFromMessage(fresh.message, fresh.type);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (buffer && buffer.length) return buffer;
        if (errors) errors.push('retry: empty buffer');
        return null;
    } catch (error) {
        console.error('[ViewOnce] Retry download error:', error.message);
        if (errors) errors.push(`retry: ${error.message}`);
        return null;
    }
}

// WhatsApp strips the media URL/directPath from the QUOTED copy of a
// view-once, so a plain download has nothing to fetch. downloadMediaMessage
// with reuploadRequest asks the original sender's phone to re-upload the
// media — the standard way view-once retrieval works.
async function downloadViaReupload(conn, mek, context, quoted, errors) {
    try {
        if (!conn || typeof conn.updateMediaMessage !== 'function') {
            if (errors) errors.push('reupload: not supported by this connection');
            return null;
        }
        let msgObj = null;
        if (quoted && quoted.message) {
            msgObj = quoted.key ? quoted : { key: { remoteJid: context.from, id: getStanzaId(mek), participant: getQuotedSender(mek, quoted) }, message: quoted.message };
        } else {
            const ctxInfo = mek?.message?.extendedTextMessage?.contextInfo ||
                mek?.message?.imageMessage?.contextInfo ||
                mek?.message?.videoMessage?.contextInfo;
            const rawQuoted = ctxInfo?.quotedMessage;
            if (rawQuoted) {
                msgObj = { key: { remoteJid: context.from, id: getStanzaId(mek), participant: getQuotedSender(mek, quoted) }, message: rawQuoted };
            }
        }
        if (!msgObj || !msgObj.message) {
            if (errors) errors.push('reupload: quoted message not available');
            return null;
        }
        // Ask the original sender's phone to re-upload the media. This fills
        // url/directPath back into the message object. The socket has no
        // query timeout, so race it against our own.
        const silentLogger = { level: 'silent', info() {}, warn() {}, error() {}, debug() {}, trace() {}, child() { return this; } };
        const reupload = conn.updateMediaMessage(msgObj);
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('sender phone did not respond in time')), 45000));
        await Promise.race([reupload, timeout]);
        const buffer = await downloadMediaMessage(msgObj, 'buffer', {}, {
            logger: silentLogger,
            reuploadRequest: conn.updateMediaMessage
        });
        if (buffer && buffer.length) return buffer;
        if (errors) errors.push('reupload: empty buffer after re-upload');
        return null;
    } catch (error) {
        console.error('[ViewOnce] Reupload download error:', error && error.stack ? error.stack : error);
        if (errors) errors.push(`reupload: ${error.message}`);
        return null;
    }
}

// The quoted copy of a view-once message often arrives with stripped media
// fields, so as a last resort fetch the ORIGINAL message from the bot's
// message store (bound in main.js as conn.store) and download from it.
async function downloadFromStore(conn, mek, context, errors) {
    try {
        const store = conn?.store;
        if (!store || typeof store.loadMessage !== 'function') {
            if (errors) errors.push('store: not available');
            return null;
        }
        const stanzaId = getStanzaId(mek);
        if (!stanzaId) {
            if (errors) errors.push('store: no stanza id');
            return null;
        }
        let original = await store.loadMessage(context.from, stanzaId);
        if (!original?.message && store.messages) {
            // The same chat can be keyed under a different jid form
            // (@lid vs @s.whatsapp.net); message ids are unique, so scan all.
            for (const jid of Object.keys(store.messages)) {
                const found = await store.loadMessage(jid, stanzaId);
                if (found?.message) { original = found; break; }
            }
        }
        if (!original?.message) {
            if (errors) errors.push('store: asal message memory mein nahi mili (bot restart ke baad purane messages nahi rehte)');
            return null;
        }
        const { content, isViewOnce } = unwrapViewOnce(original.message);
        if (!isViewOnce) {
            if (errors) errors.push('store: message view-once nahi hai');
            return null;
        }
        const media = getMedia(content);
        if (!media) {
            if (errors) errors.push('store: media type nahi mila');
            return null;
        }
        const stream = await downloadContentFromMessage(media.message, media.type);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (buffer.length) return buffer;
        if (errors) errors.push('store: empty buffer');
        return null;
    } catch (error) {
        console.error('[ViewOnce] Store download error:', error.message);
        if (errors) errors.push(`store: ${error.message}`);
        return null;
    }
}

function getStanzaId(mek) {
    const message = mek?.message || {};
    const contextInfo = message.extendedTextMessage?.contextInfo ||
        message.imageMessage?.contextInfo ||
        message.videoMessage?.contextInfo ||
        message.audioMessage?.contextInfo ||
        message.documentMessage?.contextInfo;
    return contextInfo?.stanzaId || null;
}

// First resort: media the bot cached the moment the view-once arrived.
function getCachedMedia(conn, mek, context) {
    try {
        const cache = conn?.store?.mediaCache;
        if (!cache || typeof cache.get !== 'function') return null;
        const stanzaId = getStanzaId(mek);
        if (!stanzaId) return null;
        const hit = cache.get(`${context.from}:${stanzaId}`);
        if (hit) return hit;
        // Same chat may be cached under a different jid form; ids are unique.
        for (const [key, value] of cache.entries()) {
            if (key.endsWith(`:${stanzaId}`)) return value;
        }
        return null;
    } catch (error) {
        return null;
    }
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

function isOwnMediaReply(mek, quoted, sender) {
    const quotedSender = normalizeJid(getQuotedSender(mek, quoted));
    const currentSender = normalizeJid(sender);
    return Boolean(quotedSender && currentSender && quotedSender === currentSender);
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
        const stanzaId = getStanzaId(mek);
        const errors = [];
        let buffer = null;
        let mediaType = media?.type || null;
        let mediaMime = media?.message?.mimetype || '';
        let mediaCaption = media?.message?.caption || '';
        let mediaFileName = media?.message?.fileName || 'view-once-file';
        let mediaPtt = Boolean(media?.message?.ptt);

        // 1) RAZA-style step 1: seedha download quoted copy se — view-once
        //    KHOLNE SE PEHLE .vv lagaya jaye to aksar yahi kaam kar jata hai.
        if (!buffer && media) buffer = await downloadMedia(media, quoted, errors);
        // 2) Media cached by the bot the moment this view-once arrived.
        const cached = getCachedMedia(conn, mek, context);
        if (!buffer && cached && cached.buffer && cached.buffer.length) {
            buffer = cached.buffer;
            mediaType = cached.type || mediaType;
            mediaMime = cached.mimetype || mediaMime;
            mediaCaption = cached.caption || mediaCaption;
        }
        // 3) RAZA-style step 2: bot ke store mein saved ASAL message se
        //    (loadMessage) — kholne ke baad bhi, jab tak store mein hai.
        if (!buffer) buffer = await downloadFromStore(conn, mek, context, errors);
        // 4) The captured RAW original message (mediaKey/directPath intact).
        if (!buffer) buffer = await downloadFromRawOriginal(conn, stanzaId, errors);
        // 5) RAZA-style step 3: media retry — sender ke phone se dobara
        //    upload karwa kar usi object se download.
        if (!buffer) buffer = await downloadViaRetry(conn, mek, context, quoted, errors);
        // 6) downloadMediaMessage + reuploadRequest wala purana rasta.
        if (!buffer) buffer = await downloadViaReupload(conn, mek, context, quoted, errors);
        if (!buffer || !buffer.length) {
            return reply(`❌ Media download nahi ho saki.\n🔍 Wajah: ${errors.length ? errors.join(' | ') : 'koi tareeqa kaam nahi kia'}\nYe pura message bhej dein — isi wajah se asal masla fix hoga.`);
        }
        if (!mediaType || !['image', 'video', 'audio', 'document'].includes(mediaType)) mediaType = 'image';

        const originalCaption = mediaCaption || '';
        const caption = `🌸 *View Once Retrieved*\n\n${originalCaption ? `📝 *Caption:* ${originalCaption}\n` : ''}📁 *Type:* ${mediaType}\n📦 *Size:* ${formatBytes(buffer.length)}\n📢 *Channel:* ${config.CHANNEL_LINK || 'https://whatsapp.com/channel/0029VbEHpir6mYPSxtiCRs2q'}\n\n> *Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍*`;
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
        if (mediaType === 'image') outgoing = { image: buffer, caption, mimetype: mediaMime || 'image/jpeg', contextInfo };
        else if (mediaType === 'video') outgoing = { video: buffer, caption, mimetype: mediaMime || 'video/mp4', contextInfo };
        else if (mediaType === 'audio') outgoing = { audio: buffer, mimetype: mediaMime || 'audio/mpeg', ptt: mediaPtt };
        else outgoing = { document: buffer, fileName: mediaFileName, mimetype: mediaMime || 'application/octet-stream', caption, contextInfo };

        await conn.sendMessage(from, { react: { text: '🌸', key: mek.key } }).catch(() => {});
        await conn.sendMessage(sender || m?.sender || from, outgoing, { quoted: fakevCard });
        await conn.sendMessage(from, { react: { text: '💖', key: mek.key } }).catch(() => {});
    } catch (error) {
        console.error('[ViewOnce] Error:', error);
        return reply(`❌ View-once error: ${error.message}`);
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
    pattern: 'vv', alias: ['vv3', 'viewonce', 'getvv', 'savemedia'],
    react: '👑', desc: 'Retrieve view-once media', category: 'owner', filename: __filename
}, async (conn, mek, m, context) => {
    if (context.isOwner !== true && context.isCreator !== true) return context.reply('🌸 Sirf 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 yeh command use kar sakta hai.');
    if (!context.isReply) return context.reply('🌸 View-once image/video/audio par reply karke `.vv` bhejein.');
    return handleViewOnce(conn, mek, m, context);
});

waqar({
    pattern: 'vv2', alias: ['sendvv', 'dmvv', 'saveto'],
    react: '💕', desc: 'Send view-once media to DM', category: 'owner', filename: __filename
}, async (conn, mek, m, context) => {
    if (context.isOwner !== true && context.isCreator !== true) return context.reply('🌸 Sirf 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 yeh command use kar sakta hai.');
    if (!context.isReply) return context.reply('🌸 View-once message par reply karke `.vv2` bhejein.');
    return handleViewOnce(conn, mek, m, context);
});

waqar({
    pattern: 'vvset', alias: ['autovv'], react: '👻', desc: 'Toggle automatic view-once retrieval', category: 'owner', filename: __filename
}, async (conn, mek, m, { reply, text, isOwner, isCreator }) => {
    if (isOwner !== true && isCreator !== true) return reply('🌸 Sirf 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 yeh setting change kar sakta hai.');
    const action = String(text || 'status').trim().toLowerCase();
    if (['on', 'enable', 'true'].includes(action)) config.AUTO_VIEW_ONCE = 'true';
    else if (['off', 'disable', 'false'].includes(action)) config.AUTO_VIEW_ONCE = 'false';
    else return reply(`👻 Auto View Once: ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\nUse: .vvset on / .vvset off`);
    return reply(`✅ Auto View Once ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\nView-once par reply karke koi bhi normal text bhejein; emoji ki zaroorat nahi.`);
});

waqar({
    pattern: 'vvkeywords', alias: ['vvlist', 'viewkeywords'], react: '📋', desc: 'Show view-once keywords', category: 'owner', filename: __filename
}, async (conn, mek, m, { reply, isOwner, isCreator }) => {
    if (isOwner !== true && isCreator !== true) return reply('🌸 Owner only command.');
    return reply(`📋 View-once keywords (${positiveKeywords.length}):\n${positiveKeywords.join(', ')}\n\nAuto mode: ${config.AUTO_VIEW_ONCE === 'true' ? 'ON' : 'OFF'}\nUse .vvset on/off`);
});

module.exports = { handleViewOnce, unwrapViewOnce, isOwnMediaReply };
