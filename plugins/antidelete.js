// ============================================
// 🌸 ANTI-DELETE - 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 (FULLY FIXED)
// 👑 Developer: 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// 🔥 Complete Working with Main.js Integration
// ============================================

const config = require('../settings');
const { waqar } = require('../waqar');
const { downloadContentFromMessage, jidNormalizedUser } = require('@whiskeysockets/baileys');
const fs = require('fs-extra');
const path = require('path');

// ════════════════════════════════════════════════════════════
// 📁 ANTI-DELETE - Storage
// ════════════════════════════════════════════════════════════
const ANTI_DELETE_SETTINGS_FILE = path.join(__dirname, '../data/antidelete-settings.json');
let antiDeleteSettings = new Map();
try {
    if (fs.existsSync(ANTI_DELETE_SETTINGS_FILE)) {
        const saved = fs.readJsonSync(ANTI_DELETE_SETTINGS_FILE);
        for (const [jid, enabled] of Object.entries(saved || {})) antiDeleteSettings.set(jid, enabled === true);
    }
} catch (error) {
    console.warn(`[AntiDelete] Settings load skipped: ${error.message}`);
}
let antiDeleteEnabled = false;
const deletedMessages = new Map(); // Store deleted messages
const DELETED_LOG_FILE = path.join(__dirname, '../data/deleted_messages.json');

function normalizeUserJid(jid) {
    const raw = String(jid || '').trim();
    if (!raw || raw.endsWith('@g.us')) return '';
    if (raw.includes('@')) return jidNormalizedUser(raw);
    const number = raw.split(':')[0].replace(/[^0-9]/g, '');
    return number ? `${number}@s.whatsapp.net` : '';
}

function saveAntiDeleteSettings() {
    try {
        fs.ensureDirSync(path.dirname(ANTI_DELETE_SETTINGS_FILE));
        fs.writeJsonSync(ANTI_DELETE_SETTINGS_FILE, Object.fromEntries(antiDeleteSettings), { spaces: 2 });
    } catch (error) {
        console.warn(`[AntiDelete] Settings save skipped: ${error.message}`);
    }
}

function isAntiDeleteEnabledFor(jid) {
    if (config.ANTIDELETE_GLOBAL === 'true') return true;
    const userJid = normalizeUserJid(jid);
    return Boolean(userJid && antiDeleteSettings.get(userJid) === true);
}

async function forwardDeletedMedia(conn, ownerJid, deletedMsg) {
    let content = deletedMsg?.message;
    for (let i = 0; i < 3 && content; i++) {
        if (content.ephemeralMessage?.message) content = content.ephemeralMessage.message;
        else if (content.viewOnceMessage?.message) content = content.viewOnceMessage.message;
        else if (content.viewOnceMessageV2?.message) content = content.viewOnceMessageV2.message;
        else if (content.viewOnceMessageV2Extension?.message) content = content.viewOnceMessageV2Extension.message;
        else break;
    }
    const media = content?.imageMessage ? ['image', content.imageMessage] :
        content?.videoMessage ? ['video', content.videoMessage] :
        content?.audioMessage ? ['audio', content.audioMessage] :
        content?.documentMessage ? ['document', content.documentMessage] :
        content?.stickerMessage ? ['sticker', content.stickerMessage] : null;
    if (!media) return false;
    try {
        const [type, message] = media;
        const chunks = [];
        const stream = await downloadContentFromMessage(message, type);
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) return false;
        const payload = type === 'image'
            ? { image: buffer, caption: message.caption || '🗑️ Deleted image', mimetype: message.mimetype || 'image/jpeg' }
            : type === 'video'
                ? { video: buffer, caption: message.caption || '🗑️ Deleted video', mimetype: message.mimetype || 'video/mp4' }
                : type === 'audio'
                    ? { audio: buffer, mimetype: message.mimetype || 'audio/mpeg', ptt: Boolean(message.ptt) }
                    : type === 'document'
                        ? { document: buffer, fileName: message.fileName || 'deleted-file', mimetype: message.mimetype || 'application/octet-stream' }
                        : { sticker: buffer, mimetype: message.mimetype || 'image/webp' };
        await conn.sendMessage(ownerJid, payload);
        return true;
    } catch (error) {
        console.log(`[AntiDelete] Direct media forward skipped: ${error.message}`);
        return false;
    }
}

// ============================================
// 💾 Save deleted messages to file
// ============================================
async function saveDeletedToFile() {
    try {
        const data = Array.from(deletedMessages.entries()).map(([key, value]) => ({
            key,
            ...value
        }));
        
        const dir = path.join(__dirname, '../data');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        
        await fs.writeJson(DELETED_LOG_FILE, data, { spaces: 2 });
        return true;
    } catch (error) {
        console.error('[AntiDelete] Save to file error:', error.message);
        return false;
    }
}

// ============================================
// 📥 Load deleted messages from file
// ============================================
async function loadDeletedFromFile() {
    try {
        if (fs.existsSync(DELETED_LOG_FILE)) {
            const data = await fs.readJson(DELETED_LOG_FILE);
            for (const item of data) {
                deletedMessages.set(item.key, item);
            }
            console.log(`[AntiDelete] Loaded ${deletedMessages.size} deleted messages`);
        }
        return true;
    } catch (error) {
        console.error('[AntiDelete] Load from file error:', error.message);
        return false;
    }
}

// Load on startup
loadDeletedFromFile();

// ============================================
// 🎀 GIRL STYLE MESSAGE HELPER
// ============================================
function girlBox(title, rows) {
    const body = rows.map(([emoji, label, value]) => 
        `│  ✿ ${emoji} ${label}: ${value || ''}`
    ).join('\n');
    return `
╭────────────────────◇
│  ✿ ${title} ✿
│  ✌︎㋡━━━━━━━━━✌︎㋡
${body}
╰────────────────────○

> 🦋⃟ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍𝙄 🦋⃟‌💙࿐
`;
}

// ============================================
// 🛡️ ANTI-DELETE DETECTOR - PRIVATE CHAT ONLY
// ============================================

async function handleAntiDelete(conn, updates, store, botNumber) {
    try {
        const updateList = Array.isArray(updates) ? updates : (updates?.messages || []);
        if (!updateList.length) return;

        for (const update of updateList) {
            try {
                if (!update || !update.key) continue;
                
                    // Revoke events can arrive as messages.update entries or as
                    // protocol-message upserts, depending on the Baileys version.
                    const protocolMessage = update.update?.message?.protocolMessage ||
                        update.message?.protocolMessage;
                    const isDeleted = protocolMessage &&
                        (protocolMessage.type === 0 || protocolMessage.type === 'REVOKE');
                
                if (isDeleted) {
                    const protocolMsg = protocolMessage;
                    const deletedMsgId = protocolMsg.key?.id;
                    const deletedMsgJid = protocolMsg.key?.remoteJid || update.key?.remoteJid;
                    
                    if (!deletedMsgId || !deletedMsgJid) continue;
                    
                    // 🔥 FIXED: Try multiple ways to get deleted message
                    let deletedMsg = null;
                    
                    // Method 1: From store
                    if (store && store.messages && store.messages[deletedMsgJid]) {
                        deletedMsg = store.messages[deletedMsgJid].find(
                            m => m.key && m.key.id === deletedMsgId
                        );
                    }
                    
                    // Method 2: From global cache
                    if (!deletedMsg && global.messageCache) {
                        deletedMsg = global.messageCache.get(deletedMsgId);
                    }
                    
                    // Method 3: From store.loadMessage
                    if (!deletedMsg && store && typeof store.loadMessage === 'function') {
                        try {
                            deletedMsg = await store.loadMessage(deletedMsgJid, deletedMsgId);
                        } catch (e) {}
                    }
                    
                    if (!deletedMsg || !deletedMsg.message) {
                        console.log(`[AntiDelete] ⚠️ Could not retrieve message: ${deletedMsgId}`);
                        continue;
                    }
                    
                    // Extract deleted message content
                    let content = 'Unknown';
                    let msgType = 'text';
                    let mediaType = '';
                    const msg = deletedMsg.message;
                    
                    if (msg.conversation) {
                        content = msg.conversation;
                        msgType = 'text';
                    } else if (msg.extendedTextMessage?.text) {
                        content = msg.extendedTextMessage.text;
                        msgType = 'text';
                    } else if (msg.imageMessage) {
                        content = msg.imageMessage.caption || '📷 Image';
                        msgType = 'image';
                        mediaType = 'Image';
                    } else if (msg.videoMessage) {
                        content = msg.videoMessage.caption || '🎬 Video';
                        msgType = 'video';
                        mediaType = 'Video';
                    } else if (msg.audioMessage) {
                        content = '🎵 Audio';
                        msgType = 'audio';
                        mediaType = 'Audio';
                    } else if (msg.documentMessage) {
                        content = msg.documentMessage.fileName || '📄 Document';
                        msgType = 'document';
                        mediaType = 'Document';
                    } else if (msg.stickerMessage) {
                        content = '🎨 Sticker';
                        msgType = 'sticker';
                        mediaType = 'Sticker';
                    } else if (msg.pollCreationMessage) {
                        content = '📊 Poll: ' + (msg.pollCreationMessage.name || '');
                        msgType = 'poll';
                        mediaType = 'Poll';
                    } else if (msg.contactMessage) {
                        content = '👤 Contact: ' + (msg.contactMessage.displayName || '');
                        msgType = 'contact';
                        mediaType = 'Contact';
                    } else if (msg.locationMessage) {
                        content = '📍 Location';
                        msgType = 'location';
                        mediaType = 'Location';
                    } else {
                        content = '📨 Unknown type';
                        msgType = 'unknown';
                        mediaType = 'Unknown';
                    }
                    
                    const sender = deletedMsg.key.participant || deletedMsg.key.remoteJid;
                    if (!isAntiDeleteEnabledFor(sender)) continue;
                    const senderName = sender ? sender.split('@')[0] : 'Unknown';
                    const groupJid = deletedMsg.key.remoteJid;
                    const groupName = groupJid ? groupJid.split('@')[0] : 'Unknown';
                    const isGroup = groupJid?.endsWith('@g.us') || false;
                    
                    console.log(`[AntiDelete] 🗑️ ${senderName} deleted: ${content.substring(0, 30)}`);
                    
                    // Store for later
                    const deleteInfo = {
                        sender,
                        senderName,
                        content,
                        msgType,
                        mediaType,
                        groupJid,
                        groupName,
                        isGroup,
                        deletedMsgId,
                        timestamp: new Date().toISOString(),
                        fullMessage: deletedMsg.message
                    };
                    
                    const key = `${deletedMsgJid}_${deletedMsgId}`;
                    deletedMessages.set(key, deleteInfo);
                    
                    // Save to file
                    await saveDeletedToFile();
                    
                    // Send recovery only to the connected bot account's private chat.
                    // Do not send deleted content to the group or configured owner.
                    const candidates = [conn?.user?.id, conn?.authState?.creds?.me?.id, botNumber];
                    let botPrivateJid = '';
                    for (const candidate of candidates) {
                        const raw = String(candidate || '').trim();
                        if (!raw) continue;
                        if (raw.includes('@')) {
                            const jid = jidNormalizedUser(raw);
                            if (jid?.endsWith('@s.whatsapp.net')) { botPrivateJid = jid; break; }
                        }
                        const number = raw.split(':')[0].replace(/[^0-9]/g, '');
                        if (number) { botPrivateJid = `${number}@s.whatsapp.net`; break; }
                    }
                    if (botPrivateJid) {
                        try {
                            const privateMsg = `╭────────────────────◇
│ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
│  ✿━━━━━━━━━━━━━━━✿
│  ✿ 👤 Sender: ${senderName}
│  ✿ 📝 Content: ${content}
│  ✿ 📁 Type: ${msgType}${mediaType ? ` (${mediaType})` : ''}
│  ✿ 👥 Group: ${isGroup ? groupName : 'Private Chat'}
│  ✿ 🆔 ID: ${deletedMsgId}
│  ✿ 🕐 Time: ${new Date().toLocaleString()}
│  ✿ ━━━━━━━━━━━━━━━✿
│🦋⃟ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 🦋⃟‌💙
╰────────────────────○`;
                                
                                await conn.sendMessage(botPrivateJid, { text: privateMsg });
                                const mediaForwarded = await forwardDeletedMedia(conn, botPrivateJid, deletedMsg);
                                // Text and unsupported types still use Baileys' original forward.
                                if (!mediaForwarded && typeof conn.copyNForward === 'function') {
                                    try { await conn.copyNForward(botPrivateJid, deletedMsg, true); } catch (copyError) {
                                        console.log(`[AntiDelete] Original copy skipped: ${copyError.message}`);
                                    }
                                }
                                console.log(`[AntiDelete] ✅ Recovery sent privately to bot account`);
                        } catch (e) {
                            console.error('[AntiDelete] Private delivery error:', e.message);
                        }
                    }
                }
            } catch (updateError) {
                console.error('[AntiDelete] Update error:', updateError.message);
            }
        }
        
    } catch (error) {
        console.error('[AntiDelete] Fatal error:', error.message);
    }
}

// ============================================
// 📊 GET DELETED MESSAGES
// ============================================
function getDeletedMessages(limit = 20) {
    const entries = Array.from(deletedMessages.entries());
    const recent = entries.slice(-limit).reverse();
    return recent.map(([key, value]) => ({ key, ...value }));
}

// ============================================
// 🗑️ CLEAR DELETED MESSAGES
// ============================================
async function clearDeletedMessages() {
    deletedMessages.clear();
    await saveDeletedToFile();
    return true;
}

// ============================================
// 👑 ANTI-DELETE COMMAND
// ============================================

waqar({
    pattern: "antidelete",
    alias: ['antidel', 'ad', 'adel'],
    react: "🌸",
    desc: "🌸 Toggle anti-delete feature",
    category: "security",
    filename: __filename
},
async (conn, mek, m, { from, reply, text }) => {
    try {
        const action = (text || '').toLowerCase().trim();
        const userJid = normalizeUserJid(mek?.key?.participant || mek?.key?.remoteJid || from);
        if (!userJid) return reply('❌ User chat could not be identified. Please try again in a private chat.');
        const userEnabled = isAntiDeleteEnabledFor(userJid);
        
        // 📊 STATUS CHECK
        if (!action || action === 'status') {
            const statusEmoji = userEnabled ? '🟢' : '🔴';
            const statusText = userEnabled ? '✅ ENABLED' : '❌ DISABLED';
            
            return reply(girlBox('𝗔𝗡𝗧𝗜-𝗗𝗘𝗟𝗘𝗧𝗘 𝗦𝗧𝗔𝗧𝗨𝗦', [
                [statusEmoji, 'Status', statusText],
                ['🛡️', 'Protection', userEnabled ? 'Active' : 'Inactive'],
                ['💾', 'Deleted Msgs', `${deletedMessages.size} saved`],
                ['👤', 'Your account', userJid.split('@')[0]]
            ]));
        }
        
        // ✅ ENABLE
        if (action === 'on' || action === 'enable' || action === 'true') {
            antiDeleteSettings.set(userJid, true);
            saveAntiDeleteSettings();
            return reply(girlBox('𝗔𝗡𝗧𝗜-𝗗𝗘𝗟𝗘𝗧𝗘 𝗘𝗡𝗔𝗕𝗟𝗘𝗗', [
                ['✅', 'Status', 'Protection Activated'],
                ['🛡️', 'Action', 'Deleted messages will be saved'],
                    ['💾', 'Delivery', 'Sent to connected bot account DM'],
                ['👑', 'By', '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍']
            ]));
        } 
        
        // ❌ DISABLE
        if (action === 'off' || action === 'disable' || action === 'false') {
            antiDeleteSettings.set(userJid, false);
            saveAntiDeleteSettings();
            return reply(girlBox('𝗔𝗡𝗧𝗜-𝗗𝗘𝗟𝗘𝗧𝗘 𝗗𝗜𝗦𝗔𝗕𝗟𝗘𝗗', [
                ['❌', 'Status', 'Protection Deactivated'],
                ['🛡️', 'Action', 'Deleted messages will NOT be saved'],
                ['👑', 'By', '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍']
            ]));
        } 
        
        // 📋 VIEW DELETED MESSAGES
        if (action === 'list' || action === 'view') {
            if (deletedMessages.size === 0) {
                return reply(`🌸 No deleted messages saved yet! 💕`);
            }
            
            let list = `📋 *Deleted Messages* (${deletedMessages.size})\n\n`;
            let count = 0;
            for (const [key, info] of deletedMessages) {
                count++;
                list += `${count}. ${info.senderName}: ${info.content.substring(0, 50)}${info.content.length > 50 ? '...' : ''}\n`;
                if (count >= 10) break;
            }
            list += `\n📌 Use .antidelete clear to clear all`;
            
            return reply(list);
        }
        
        // 🗑️ CLEAR DELETED MESSAGES
        if (action === 'clear') {
            await clearDeletedMessages();
            return reply(`🌸 All deleted messages cleared! 💖`);
        }
        
        // ❓ HELP
        return reply(girlBox('𝗔𝗡𝗧𝗜-𝗗𝗘𝗟𝗘𝗧𝗘 𝗛𝗘𝗟𝗣', [
            ['📌', 'Commands', ''],
            ['🟢', 'Enable', '.antidelete on'],
            ['🔴', 'Disable', '.antidelete off'],
            ['📊', 'Status', '.antidelete status'],
            ['📋', 'List', '.antidelete list'],
            ['🗑️', 'Clear', '.antidelete clear']
        ]));
        
    } catch (error) {
        console.error("🌸 Anti-Delete Error:", error);
        return reply(`🌸 Error: ${error.message} 💕`);
    }
});

// ============================================
// 🔥 API ROUTES FOR ANTI-DELETE
// ============================================

// These will be added to main.js routes
const antiDeleteRoutes = {
    // Get deleted messages
    getLogs: (req, res) => {
        const limit = parseInt(req.query.limit) || 20;
        const logs = getDeletedMessages(limit);
        res.json({
            status: true,
            data: {
                total: deletedMessages.size,
                messages: logs
            }
        });
    },
    
    // Clear deleted messages
    clearLogs: async (req, res) => {
        await clearDeletedMessages();
        res.json({
            status: true,
            message: 'Deleted messages cleared successfully'
        });
    },
    
    // Toggle anti-delete
    toggle: (req, res) => {
        const { enable } = req.query;
        if (enable === 'true') {
            antiDeleteEnabled = true;
        } else if (enable === 'false') {
            antiDeleteEnabled = false;
        }
        res.json({
            status: true,
            data: {
                enabled: antiDeleteEnabled,
                deletedCount: deletedMessages.size
            }
        });
    }
};

// ============================================
// 📤 EXPORT
// ============================================

module.exports = {
    handleAntiDelete,
    antiDeleteEnabled,
    getDeletedMessages,
    clearDeletedMessages,
    antiDeleteRoutes,
    deletedMessages
};

console.log('🌸 ANTI-DELETE plugin loaded successfully! 💖');
