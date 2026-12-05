// ============================================
// 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 - FULL FIXED MAIN.JS
// 👑 Developer: ᴍᴀʀᴄᴏ ᴍᴀʟɪᴋ-ᴍᴅ
// 🔥 Reply System + React API + All Features
// ============================================

const {
    default: makeWASocket,
    useMultiFileAuthState,
    fetchLatestBaileysVersion,
    delay,
    makeCacheableSignalKeyStore,
    jidNormalizedUser,
    Browsers,
    DisconnectReason,
    jidDecode,
    downloadContentFromMessage,
    getContentType,
} = require('raza-baileys');

// ========== SETTINGS.JS SE FETCH ==========
const config = require('./settings');
const { sms } = require('./lib/msg');
const events = require('./waqar');
const QRCode = require('qrcode');

// ========== GITHUB SESSION MANAGER ==========
const {
    saveSessionToGitHub,
    getSessionFromGitHub,
    deleteSessionFromGitHub,
    getAllSessionsFromGitHub,
} = require('./lib/githubSession');

// ============================================
// 🔥 IMPORT AUTO REACT/VOTE (NO JOB SYSTEM)
// ============================================

const { 
    autoReactToChannel, 
    autoVoteToPoll, 
    autoReactAndVote
} = require('./lib/autoReactVote');

// ============================================
// 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 MAIN.JS
// 👑 Developer: Marco 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// ============================================

// ── Import anti-call handler ──
const { registerAntiCall } = require('./lib/anticall');

// ============================================
// 📊 ANTI-DELETE API ROUTES
// ============================================

const { 
    getDeletedMessages, 
    clearDeletedMessages, 
    antiDeleteRoutes 
} = require('./plugins/antidelete');


// ========== ANTI-DELETE ==========
const { handleAntiDelete } = require('./plugins/antidelete');

const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const pino = require('pino');
const crypto = require('crypto');
const FileType = require('file-type');
const axios = require('axios');
const moment = require('moment-timezone');
const chalk = require('chalk');
const { waitForPairingReady, withTimeout } = require('./lib/pairing-readiness');

// Use the official Baileys Ubuntu/Chrome profile by default because WhatsApp
// phone-number pairing rejects the Android browser identity in this flow.
// Android remains opt-in with BAILEYS_BROWSER=android for diagnostics.
function getBaileysBrowser() {
    const browser = String(process.env.BAILEYS_BROWSER || 'ubuntu').toLowerCase();
    if (browser === 'ubuntu') return Browsers.ubuntu('Chrome');
    if (browser === 'macos') return Browsers.macOS('Chrome');
    return Browsers.android('Chrome');
}

// ========== IMPORT 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 FEATURES ==========
const GroupEvents = require('./lib/groupevents');
const { PresenceControl, BotActivityFilter } = require('./data/presence');
const { getPrefix } = require('./lib/prefix');
const { handleReaction } = require('./lib/reaction');
const { fakevCard } = require('./lib/fakevCard');

// ========== GITHUB CONFIG CHECK ==========
const GITHUB_TOKEN = config.GITHUB_TOKEN || process.env.GITHUB_TOKEN;
const GITHUB_REPO = config.GITHUB_REPO || process.env.GITHUB_REPO;

if (!GITHUB_TOKEN || !GITHUB_REPO) {
    console.log(chalk.yellow('[Session] GITHUB_TOKEN/GITHUB_REPO not set - sessions are kept on local disk only (session/ folder).'));
}

// ========== SETTINGS.JS SE VALUES ==========
const prefix = config.PREFIX || '.';
const mode = config.MODE || config.WORK_TYPE || 'public';
const BOT_NAME = config.BOT_NAME || '💕⃝🕊️ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 💕⃝🕊️';
const OWNER_NAME = config.OWNER_NAME || '𝐀𝐍𝐍𝐔 𝐃𝐎𝐍';
const OWNER_NUMBER = config.OWNER_NUMBER || ['923235605702'];

// ========== CHANNEL SETTINGS ==========
const CHANNEL_IDS = config.CHANNEL_IDS || [];

const REACT_EMOJIS = config.REACT_EMOJIS || [
    "🤍", "🥰", "🪸", "🖤", "💜", "💙", "💚", "💛", "🧡", "❤",
    "💝", "⚜️", "〽️", "🍫", "🍧", "🍨", "🍷", "🥃", "😘",
    "🤡", "🤤", "🤠", "🔥", "👑", "💯", "😍", "💖", "✨", "🎉"
];

const router = express.Router();

// ========== SMART CACHE ==========
class SmartCache {
    constructor(maxSize = 300, cleanupInterval = 180000) {
        this.cache = new Map();
        this.maxSize = maxSize;
        this.hits = 0;
        this.misses = 0;
        this.statsInterval = setInterval(() => this.logStats(), 1800000);
        this.cleanupInterval = setInterval(() => this.cleanupOld(), cleanupInterval);
    }

    set(key, value, ttl = 3600000) {
        if (this.cache.size >= this.maxSize) {
            this.evictLRU();
        }
        this.cache.set(key, {
            value,
            timestamp: Date.now(),
            ttl,
            lastAccess: Date.now()
        });
    }

    get(key) {
        const item = this.cache.get(key);
        if (!item) {
            this.misses++;
            return null;
        }
        if (Date.now() - item.timestamp > item.ttl) {
            this.cache.delete(key);
            this.misses++;
            return null;
        }
        item.lastAccess = Date.now();
        this.hits++;
        return item.value;
    }

    delete(key) { this.cache.delete(key); }
    clear() { this.cache.clear(); this.hits = 0; this.misses = 0; }

    evictLRU() {
        if (this.cache.size === 0) return;
        let lruKey = null;
        let lruTime = Date.now();
        for (const [key, value] of this.cache.entries()) {
            if (value.lastAccess < lruTime) {
                lruTime = value.lastAccess;
                lruKey = key;
            }
        }
        if (lruKey) {
            this.cache.delete(lruKey);
        }
    }

    cleanupOld() {
        const now = Date.now();
        let deleted = 0;
        for (const [key, value] of this.cache.entries()) {
            if (now - value.timestamp > value.ttl) {
                this.cache.delete(key);
                deleted++;
            }
        }
        if (deleted > 0 && config.DEBUG === "true") {
            console.log(chalk.gray(`[ 🧹 ] Cache cleaned: ${deleted} expired`));
        }
    }

    logStats() {
        const total = this.hits + this.misses;
        if (total === 0) return;
        const hitRate = Math.round((this.hits / total) * 100);
        console.log(chalk.gray(`[ 📊 ] Cache: ${this.cache.size}/${this.maxSize} | Hit: ${hitRate}%`));
        this.hits = 0;
        this.misses = 0;
    }

    destroy() {
        clearInterval(this.statsInterval);
        clearInterval(this.cleanupInterval);
        this.clear();
    }
}

// ========== CACHE INSTANCES ==========
const messageCache = new SmartCache(300, 180000);
global.messageCache = messageCache;
const groupMetaCache = new SmartCache(100, 300000);
const userCache = new SmartCache(200, 300000);

// ========== ACTIVE SESSIONS ==========
const activeSockets = new Map();
const socketCreationTime = new Map();
const intentionalDisconnects = new Set();
const reconnectAttemptsByNumber = new Map();
const processedMessages = new Set();

// ============================================
// 🔥 FIX: SESSION STATUS TRACKING (ADDED)
// ============================================
const sessionStatus = new Map();
const sessionOperationLocks = new Map();
const sessionPersistenceQueues = new Map();

function acquireSessionOperation(number, operation) {
    if (sessionOperationLocks.has(number)) return false;
    sessionOperationLocks.set(number, operation);
    return true;
}

function releaseSessionOperation(number, operation) {
    if (sessionOperationLocks.get(number) === operation) {
        sessionOperationLocks.delete(number);
    }
}

async function snapshotAuthDirectory(sessionPath) {
    const files = {};
    if (!fs.existsSync(sessionPath)) return { format: 'baileys-multifile-v1', files };

    async function walk(directory) {
        for (const name of await fs.readdir(directory)) {
            const fullPath = path.join(directory, name);
            const stat = await fs.stat(fullPath);
            if (stat.isDirectory()) {
                await walk(fullPath);
            } else if (stat.isFile()) {
                const relativePath = path.relative(sessionPath, fullPath).split(path.sep).join('/');
                files[relativePath] = await fs.readFile(fullPath, 'utf8');
            }
        }
    }

    await walk(sessionPath);
    return { format: 'baileys-multifile-v1', files };
}

async function restoreAuthDirectory(sessionPath, snapshot) {
    if (!snapshot || snapshot.format !== 'baileys-multifile-v1' ||
        !snapshot.files || typeof snapshot.files !== 'object' || Array.isArray(snapshot.files)) {
        return false;
    }

    for (const [relativePath, content] of Object.entries(snapshot.files)) {
        const normalized = path.normalize(relativePath);
        if (path.isAbsolute(normalized) || normalized === '..' || normalized.startsWith(`..${path.sep}`)) {
            throw new Error('Invalid session snapshot path');
        }
        const targetPath = path.join(sessionPath, normalized);
        await fs.ensureDir(path.dirname(targetPath));
        await fs.writeFile(targetPath, typeof content === 'string' ? content : JSON.stringify(content));
    }
    return Object.prototype.hasOwnProperty.call(snapshot.files, 'creds.json');
}

async function persistAuthDirectory(number, sessionPath, saveCreds) {
    await saveCreds();
    const snapshot = await snapshotAuthDirectory(sessionPath);
    const saved = await saveSessionToGitHub(number, snapshot);
    if (!saved) throw new Error('GitHub did not confirm session persistence');
    return true;
}

function queueSessionPersistence(number, task) {
    const previous = sessionPersistenceQueues.get(number) || Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    sessionPersistenceQueues.set(number, current);
    return current.finally(() => {
        if (sessionPersistenceQueues.get(number) === current) sessionPersistenceQueues.delete(number);
    });
}

async function waitForSessionPersistence(number) {
    const pending = sessionPersistenceQueues.get(number);
    if (pending) await pending.catch(() => {});
}

async function closeSocketAndWait(socket, timeoutMs = 3000) {
    const ws = socket?.ws;
    if (!ws) {
        socket?.ev?.removeAllListeners();
        return;
    }
    if (ws.readyState === 3) {
        socket.ev?.removeAllListeners();
        return;
    }

    await new Promise(resolve => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        try {
            if (typeof ws.once === 'function') ws.once('close', finish);
            ws.close();
            if (ws.readyState === 3) finish();
        } catch (_) {
            finish();
        }
    });
    socket.ev?.removeAllListeners();
}

// ========== SPAM PREVENTION ==========
const RATE_LIMIT = 5;
const RATE_WINDOW = 1000;
const userMessageCounts = new Map();

function checkRateLimit(senderNumber) {
    const now = Date.now();
    const userData = userMessageCounts.get(senderNumber) || { count: 0, timestamp: now };
    if (now - userData.timestamp > RATE_WINDOW) {
        userData.count = 1;
        userData.timestamp = now;
    } else {
        userData.count++;
    }
    userMessageCounts.set(senderNumber, userData);
    return userData.count <= RATE_LIMIT;
}

// ========== STORE ==========
// Keep the RAW original of every view-once message exactly as it arrives.
// The original still carries its mediaKey/directPath; the quoted copy that
// .vv later receives has those fields stripped, which is why downloads from
// the quoted copy cannot work. Detection is a plain string scan — a message
// object is metadata only (no media bytes), so this is cheap and safe.
function captureRawViewOnce(store, msg) {
    try {
        if (!store || !msg || !msg.message || !msg.key || !msg.key.id) return;
        let raw = null;
        try { raw = JSON.stringify(msg.message); } catch (_) { return; }
        if (!raw || raw.indexOf('viewOnce') === -1) return;
        if (!store.voRaw) store.voRaw = new Map();
        if (!store.voRaw.has(msg.key.id)) {
            store.voRaw.set(msg.key.id, { key: msg.key, message: msg.message, jid: msg.key.remoteJid });
            console.log('[VO-RAW] captured', msg.key.remoteJid, msg.key.id, 'keys:', Object.keys(msg.message).join(','));
            while (store.voRaw.size > 50) store.voRaw.delete(store.voRaw.keys().next().value);
        }
    } catch (e) {
        console.log('[VO-RAW] capture error:', e && e.message);
    }
}

async function cacheViewOnceMedia(store, msg) {
    // Download view-once media the moment it arrives and keep the buffer in
    // the store, so .vv can serve it later even if WhatsApp expires the
    // server copy or strips the fields from the quoted copy.
    try {
        let current = msg && msg.message;
        if (!current) return;
        let isVO = false;
        for (let i = 0; i < 8 && current; i++) {
            const wrapper = current.viewOnceMessage || current.viewOnceMessageV2 || current.viewOnceMessageV2Extension;
            if (wrapper && wrapper.message) { isVO = true; current = wrapper.message; continue; }
            if (current.ephemeralMessage && current.ephemeralMessage.message) { current = current.ephemeralMessage.message; continue; }
            if (current.documentWithCaptionMessage && current.documentWithCaptionMessage.message) { current = current.documentWithCaptionMessage.message; continue; }
            break;
        }
        const mediaMsg = current && (current.imageMessage || current.videoMessage || current.audioMessage);
        if (!mediaMsg) { if (isVO) console.log('[VV-Cache] VO message but no media extracted:', msg.key.remoteJid, msg.key.id, 'keys:', Object.keys(current || {}).join(',')); return; }
        if (!isVO && !mediaMsg.viewOnce) return;
        const type = current.imageMessage ? 'image' : current.videoMessage ? 'video' : 'audio';
        const stream = await downloadContentFromMessage(mediaMsg, type);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) { console.log('[VV-Cache] empty download for', msg.key.remoteJid, msg.key.id); return; }
        store.mediaCache.set(msg.key.remoteJid + ':' + msg.key.id, {
            buffer, type, mimetype: mediaMsg.mimetype || '', caption: mediaMsg.caption || ''
        });
        console.log('[VV-Cache] cached', type, buffer.length + 'B', 'for', msg.key.remoteJid + ':' + msg.key.id);
        while (store.mediaCache.size > 50) {
            store.mediaCache.delete(store.mediaCache.keys().next().value);
        }
    } catch (error) {
        console.log('[VV-Cache] FAILED for', msg && msg.key && (msg.key.remoteJid + ':' + msg.key.id), '-', error && error.message);
    }
}

function createStore() {
    const store = {
        messages: {},
        mediaCache: new Map(),
        voRaw: new Map(),
        bind(ev) {
            ev.on('messages.upsert', ({ messages }) => {
                for (const msg of messages) {
                    const jid = msg.key && msg.key.remoteJid;
                    if (!jid) continue;
                    if (!store.messages[jid]) store.messages[jid] = [];
                    store.messages[jid].push(msg);
                    if (store.messages[jid].length > 200) store.messages[jid].shift();
                    captureRawViewOnce(store, msg);
                    cacheViewOnceMedia(store, msg);
                }
            });
        },
        async loadMessage(jid, id) {
            if (!store.messages[jid]) return null;
            return store.messages[jid].find(m => m.key && m.key.id === id) || null;
        }
    };
    return store;
}

const createSerial = (size) => crypto.randomBytes(size).toString('hex').slice(0, size);

// ========== GROUP ADMINS ==========
function getGroupAdmins(participants) {
    let admins = [];
    for (let i of participants) {
        if (i.admin === 'admin' || i.admin === 'superadmin') {
            admins.push(i.id);
        }
    }
    return admins;
}

// ========== NUMBER HELPERS ==========
function cleanNumber(number) {
    return String(number || "").replace(/[^0-9]/g, "");
}

function getBotNumber(socket) {
    try {
        const id = socket?.user?.id;
        if (!id) return "";
        return cleanNumber(id.includes(":") ? id.split(":")[0] : id.split("@")[0]);
    } catch { return ""; }
}

function getBotJid(socket) {
    const num = getBotNumber(socket);
    return num ? `${num}@s.whatsapp.net` : "";
}

function isNumberAlreadyConnected(number) {
    const sanitizedNumber = number.replace(/[^0-9]/g, '');
    return activeSockets.has(sanitizedNumber) && sessionStatus.get(sanitizedNumber)?.status === 'connected';
}

function getConnectionStatus(number) {
    const n = number.replace(/[^0-9]/g, '');
    const isConnected = activeSockets.has(n) && sessionStatus.get(n)?.status === 'connected';
    const connectionTime = socketCreationTime.get(n);
    return {
        isConnected,
        connectionTime: connectionTime ? new Date(connectionTime).toLocaleString() : null,
        uptime: connectionTime ? Math.floor((Date.now() - connectionTime) / 1000) : 0
    };
}

function waqarLog(message, type = 'info') {
    const icons = { info: '📝', success: '✅', error: '❌', warning: '⚠️', debug: '🐛' };
    console.log(`${icons[type] || '📝'} [𝐀𝐍𝐍𝐔 𝐃𝐎𝐍] ${new Date().toISOString()}: ${message}`);
}
//=======ANTICALL-SYSTEM=======
async function setupCallHandlers(socket, number) {
    socket.ev.on('call', async (calls) => {
        try {
            const userConfig = await getUserConfigFromMongoDB(number);
            if (userConfig.ANTI_CALL !== 'true') return;
            for (const call of calls) {
                if (call.status !== 'offer') continue;
                await socket.rejectCall(call.id, call.from);
                await socket.sendMessage(call.from, {
                    text: userConfig.REJECT_MSG || config.REJECT_MSG
                });
                waqarLog(`Auto-rejected call for ${number} from ${call.from}`, 'info');
            }
        } catch (err) {
            waqarLog(`Anti-call error for ${number}: ${err.message}`, 'error');
        }
    });
}
// ========== LOAD PLUGINS ==========
const pluginsDir = path.join(__dirname, 'plugins');
if (!fs.existsSync(pluginsDir)) fs.mkdirSync(pluginsDir, { recursive: true });
const pluginFiles = fs.readdirSync(pluginsDir).filter(f => f.endsWith('.js'));
waqarLog(`Loading ${pluginFiles.length} plugins...`, 'info');
for (const file of pluginFiles) {
    try { require(path.join(pluginsDir, file)); }
    catch (e) { waqarLog(`Failed to load plugin ${file}: ${e.stack || e.message}`, 'error'); }
}

// ========== EXTRACT MESSAGE BODY ==========
function extractMessageBody(mek) {
    const msg = mek.message;
    if (msg.conversation) return msg.conversation;
    if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
    if (msg.imageMessage?.caption) return msg.imageMessage.caption;
    if (msg.videoMessage?.caption) return msg.videoMessage.caption;
    if (msg.listResponseMessage?.singleSelectReply?.selectedRowId)
        return msg.listResponseMessage.singleSelectReply.selectedRowId;
    if (msg.buttonsResponseMessage?.selectedButtonId)
        return msg.buttonsResponseMessage.selectedButtonId;
    if (msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
        try {
            const params = JSON.parse(msg.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
            return params.id || params.selected_id || '';
        } catch (e) {}
    }
    if (msg.templateButtonReplyMessage?.selectedId) {
        return msg.templateButtonReplyMessage.selectedId;
    }
    return '';
}

// ========== EXTRACT BUTTON ID ==========
function extractButtonId(mek) {
    try {
        const msg = mek.message;
        const interactive = msg.interactiveResponseMessage;
        if (!interactive) return null;

        if (interactive?.nativeFlowResponseMessage?.paramsJson) {
            try {
                const params = JSON.parse(interactive.nativeFlowResponseMessage.paramsJson);
                return params.id || params.selected_id || null;
            } catch (e) {}
        }

        if (interactive?.singleSelectResponse?.selectedRowId) {
            return interactive.singleSelectResponse.selectedRowId;
        }

        if (interactive?.buttonResponse?.selectedButtonId) {
            return interactive.buttonResponse.selectedButtonId;
        }

        if (msg?.templateButtonReplyMessage?.selectedId) {
            return msg.templateButtonReplyMessage.selectedId;
        }

        return null;
    } catch { return null; }
}

// ========== FIND COMMAND ==========
function findCommand(cmdName) {
    try {
        const events = require("./waqar");
        const name = String(cmdName || "").trim().toLowerCase();
        return events.commands.find(cmd =>
            String(cmd.pattern || "").toLowerCase() === name ||
            (cmd.alias && cmd.alias.map(a => String(a).toLowerCase()).includes(name))
        );
    } catch { return null; }
}

// ========== HELPER FUNCTIONS FOR REACT/VOTE ==========
async function handleReactDirect(adminNumber, channelId, postId, emojis, count) {
    const allUsers = Array.from(activeSockets.keys());
    let reactingUsers = allUsers.filter(u => u !== adminNumber);

    let selectedUsers = reactingUsers;
    if (count && parseInt(count) > 0) {
        const reactCount = Math.min(parseInt(count), reactingUsers.length);
        const shuffled = reactingUsers.sort(() => 0.5 - Math.random());
        selectedUsers = shuffled.slice(0, reactCount);
    }

    if (selectedUsers.length === 0) {
        return { error: 'No other users available to react' };
    }

    const channelJid = channelId.includes('@') ? channelId : `${channelId}@newsletter`;
    const fullPostId = postId.includes('_') ? postId : `${channelId}_${postId}`;

    const results = [];
    let successCount = 0;
    let failCount = 0;

    for (const userNumber of selectedUsers) {
        try {
            const socket = activeSockets.get(userNumber);
            if (!socket) continue;

            const userJid = jidNormalizedUser(socket.user.id);
            const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];

            try {
                await socket.newsletterReactMessage(channelJid, fullPostId.toString(), randomEmoji);
            } catch (e1) {
                await socket.sendMessage(channelJid, {
                    react: {
                        text: randomEmoji,
                        key: {
                            remoteJid: channelJid,
                            id: fullPostId,
                            participant: userJid
                        }
                    }
                });
            }

            results.push({ number: userNumber, status: 'success', emoji: randomEmoji });
            successCount++;
            await delay(500);

        } catch (error) {
            results.push({ number: userNumber, status: 'failed', error: error.message });
            failCount++;
        }
    }

    return {
        channelId,
        postId,
        emojis,
        totalUsers: allUsers.length,
        reactingUsers: selectedUsers.length,
        successCount,
        failCount,
        results
    };
}

async function handleVoteDirect(adminNumber, pollId, option, count) {
    const allUsers = Array.from(activeSockets.keys());
    let votingUsers = allUsers.filter(u => u !== adminNumber);

    let selectedUsers = votingUsers;
    if (count && parseInt(count) > 0) {
        const voteCount = Math.min(parseInt(count), votingUsers.length);
        const shuffled = votingUsers.sort(() => 0.5 - Math.random());
        selectedUsers = shuffled.slice(0, voteCount);
    }

    if (selectedUsers.length === 0) {
        return { error: 'No other users available to vote' };
    }

    let pollJid = pollId;
    let pollMessageId = pollId;

    if (pollId.includes('_')) {
        const parts = pollId.split('_');
        if (parts.length === 2) {
            pollJid = parts[0];
            pollMessageId = parts[1];
        }
    }

    if (!pollJid.includes('@')) {
        pollJid = `${pollJid}@g.us`;
    }

    const results = [];
    let successCount = 0;
    let failCount = 0;

    for (const userNumber of selectedUsers) {
        try {
            const socket = activeSockets.get(userNumber);
            if (!socket) continue;

            await socket.sendMessage(pollJid, {
                pollVote: {
                    key: {
                        remoteJid: pollJid,
                        id: pollMessageId
                    },
                    selected: [parseInt(option)]
                }
            });

            results.push({ number: userNumber, status: 'success', option: parseInt(option) });
            successCount++;
            await delay(500);

        } catch (error) {
            results.push({ number: userNumber, status: 'failed', error: error.message });
            failCount++;
        }
    }

    return {
        pollId,
        option: parseInt(option),
        totalUsers: allUsers.length,
        votingUsers: selectedUsers.length,
        successCount,
        failCount,
        results
    };
}

// ============================================
// 🔥 CHANNEL REACT FUNCTIONS
// ============================================

async function reactToChannel(conn, channelJid, postId, emoji) {
    try {
        const botJid = jidNormalizedUser(conn.user.id);
        
        try {
            await conn.newsletterReactMessage(channelJid, postId.toString(), emoji);
            console.log(`[Channel] ✅ Reacted ${emoji} via newsletterReactMessage`);
            return true;
        } catch (e1) {
            try {
                await conn.sendMessage(channelJid, {
                    react: {
                        text: emoji,
                        key: {
                            remoteJid: channelJid,
                            id: postId.toString(),
                            participant: botJid
                        }
                    }
                });
                console.log(`[Channel] ✅ Reacted ${emoji} via normal react`);
                return true;
            } catch (e2) {
                console.log(`[Channel] ❌ React failed: ${e2.message}`);
                return false;
            }
        }
    } catch (error) {
        console.error('[Channel] React error:', error.message);
        return false;
    }
}


// ============================================
// 🔧 WHATSAPP WEB VERSION (fixes "Couldn't link device")
// ============================================
let WA_VERSION;
const WA_VERSION_READY = (async () => {
    try {
        const { version } = await fetchLatestBaileysVersion();
        WA_VERSION = version;
        console.log('[WA] Using WhatsApp Web version', version.join('.'));
    } catch (e) {
        console.log('[WA] Could not fetch latest version, using library default');
    }
    return WA_VERSION;
})();

// ============================================
// 🔥 MAIN PAIR FUNCTION
// ============================================

async function waqarPair(number, res = null, pairingMethod = 'code') {
    const sanitizedNumber = String(number || '').replace(/[^0-9]/g, '');
    const operation = Symbol('pair');
    let conn = null;
    let sessionPath;

    if (sanitizedNumber.length < 5) {
        if (res && !res.headersSent) return res.status(400).json({ status: 'error', message: 'A valid full phone number is required.' });
        return;
    }

    const existingSocket = activeSockets.get(sanitizedNumber);
    if (existingSocket) {
        const currentSession = sessionStatus.get(sanitizedNumber) || {};
        const currentState = currentSession.status;
        if (currentState === 'connected') {
            if (res && !res.headersSent) return res.json({ status: 'already_connected', message: 'Number is already connected' });
            return;
        }
        if (pairingMethod === 'qr' && currentSession.qr && currentSession.qrIssuedAt && Date.now() - currentSession.qrIssuedAt <= 60000) {
            const qr = await QRCode.toDataURL(currentSession.qr, { width: 320, margin: 2, errorCorrectionLevel: 'M' });
            if (res && !res.headersSent) return res.set('Cache-Control', 'no-store').json({ status: 'qr_ready', qr });
        }
        if (res && !res.headersSent) return res.status(409).json({ status: 'connection_in_progress', message: 'A pairing or reconnect attempt is already in progress.' });
        return;
    }

    if (!acquireSessionOperation(sanitizedNumber, operation)) {
        if (res && !res.headersSent) return res.status(409).json({ status: 'connection_in_progress', message: 'A session operation is already in progress.' });
        return;
    }

    try {
        sessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);

        if (fs.existsSync(sessionPath) && !fs.existsSync(path.join(sessionPath, 'creds.json'))) {
            waqarLog(`Partial local auth state found for ${sanitizedNumber}; preserving files while restoring.`, 'warning');
        }

        const localCreds = path.join(sessionPath, 'creds.json');
        if (fs.existsSync(localCreds)) {
            waqarLog(`📂 Using local session for ${sanitizedNumber}`, 'info');
        } else {
            const existingSession = await getSessionFromGitHub(sanitizedNumber);
            if (existingSession) {
                const restored = await restoreAuthDirectory(sessionPath, existingSession);
                if (!restored) {
                    if (existingSession.format === 'baileys-multifile-v1') {
                        throw new Error('GitHub session snapshot is incomplete; local files were preserved.');
                    }
                    fs.ensureDirSync(sessionPath);
                    fs.writeFileSync(localCreds, JSON.stringify(existingSession, null, 2));
                    waqarLog(`⚠️ Restored legacy creds-only session for ${sanitizedNumber}; signal keys may not be available.`, 'warning');
                } else {
                    waqarLog(`🔄 Restored complete multi-file session from GitHub for ${sanitizedNumber}`, 'success');
                }
            } else {
                waqarLog(`No saved session for ${sanitizedNumber} — new pairing required`, 'info');
            }
        }

        await WA_VERSION_READY;
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const logger = pino({ level: process.env.BAILEYS_LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'warn' : 'debug') });
        const store = createStore();

        conn = makeWASocket({
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            printQRInTerminal: false,
            logger,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 0,
            keepAliveIntervalMs: 10000,
            emitOwnEvents: false,
            fireInitQueries: true,
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            markOnlineOnConnect: config.GHOST_MODE !== 'true',
            browser: getBaileysBrowser(),
            version: WA_VERSION,
            getMessage: async () => ({}),
        });

        socketCreationTime.set(sanitizedNumber, Date.now());
        activeSockets.set(sanitizedNumber, conn);
        sessionStatus.set(sanitizedNumber, {
            status: state.creds.registered ? 'reconnecting' : 'pairing',
            lastActive: Date.now(),
            pairCode: null,
            qr: null,
            qrIssuedAt: null
        });
        store.bind(conn.ev);
        conn.store = store;
        conn.ev.on('connection.update', update => {
            if (pairingMethod !== 'qr' || !update.qr || activeSockets.get(sanitizedNumber) !== conn) return;
            const current = sessionStatus.get(sanitizedNumber) || {};
            sessionStatus.set(sanitizedNumber, {
                ...current,
                status: 'awaiting_qr',
                qr: update.qr,
                qrIssuedAt: Date.now(),
                pairCode: null,
                lastActive: Date.now()
            });
        });
        const pairingReady = state.creds.registered ? null : waitForPairingReady(conn, 45000);

        setupCallHandlers(conn, number);
        setupAutoRestart(conn, number);

        conn.decodeJid = jid => {
            if (!jid) return jid;
            if (/:\d+@/gi.test(jid)) {
                const decode = jidDecode(jid) || {};
                return (decode.user && decode.server && decode.user + '@' + decode.server) || jid;
            }
            return jid;
        };

        conn.downloadAndSaveMediaMessage = async (message, filename, attachExtension = true) => {
            const quoted = message.msg ? message.msg : message;
            const mime = (message.msg || message).mimetype || '';
            const messageType = message.mtype ? message.mtype.replace(/Message/gi, '') : mime.split('/')[0];
            const stream = await downloadContentFromMessage(quoted, messageType);
            let buffer = Buffer.from([]);
            for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
            const type = await FileType.fromBuffer(buffer);
            const trueFileName = attachExtension ? (filename + '.' + type.ext) : filename;
            await fs.writeFileSync(trueFileName, buffer);
            return trueFileName;
        };

        const persistCurrentSession = () => queueSessionPersistence(
            sanitizedNumber,
            () => persistAuthDirectory(sanitizedNumber, sessionPath, saveCreds)
        );
        conn.ev.on('creds.update', async () => {
            try {
                await persistCurrentSession();
                waqarLog(`💾 Complete session saved for ${sanitizedNumber}`, 'success');
            } catch (e) {
                console.error('[GitHub] Session snapshot save error:', e.message);
            }
        });

        if (!conn.authState.creds.registered) {
            waqarLog(`🔐 Starting NEW pairing process for ${sanitizedNumber}`, 'info');
            try {
                const readiness = await pairingReady;
                if (!readiness?.ready) {
                    throw new Error(`WhatsApp did not become ready for pairing: ${readiness?.error?.message || 'unknown connection error'}`);
                }
                if (pairingMethod === 'qr') {
                    const current = sessionStatus.get(sanitizedNumber) || {};
                    if (current.status === 'connected') {
                        if (res && !res.headersSent) res.json({ status: 'already_connected', message: 'Number is already connected' });
                    } else {
                        const qrPayload = current.qr || readiness.qr;
                        const qr = await QRCode.toDataURL(qrPayload, { width: 320, margin: 2, errorCorrectionLevel: 'M' });
                        sessionStatus.set(sanitizedNumber, {
                        ...current,
                        status: 'awaiting_qr',
                        lastActive: Date.now(),
                        qr: qrPayload,
                        qrIssuedAt: current.qrIssuedAt || Date.now(),
                        pairCode: null
                        });
                        if (res && !res.headersSent) res.set('Cache-Control', 'no-store').json({ status: 'qr_ready', qr });
                    }
                } else {
                    const code = await withTimeout(
                        conn.requestPairingCode(sanitizedNumber),
                        15000,
                        'Timed out waiting for WhatsApp pairing-code request to finish'
                    );
                    waqarLog(`Pairing code generated for ${sanitizedNumber}; waiting for WhatsApp device confirmation.`, 'success');
                    sessionStatus.set(sanitizedNumber, {
                        status: 'awaiting_pairing',
                        lastActive: Date.now(),
                        pairCode: code,
                        qr: null,
                        qrIssuedAt: null
                    });
                    if (res && !res.headersSent) res.send({ code, status: 'new_pairing' });
                }
            } catch (error) {
                waqarLog(`Failed to request pairing code: ${error.message}`, 'error');
                throw error;
            }
        } else {
            waqarLog(`✅ Using existing session for ${sanitizedNumber}`, 'success');
            sessionStatus.set(sanitizedNumber, { 
                status: 'reconnecting', 
                lastActive: Date.now(),
                pairCode: null 
            });
            if (res && !res.headersSent) {
                res.json({ status: 'reconnecting', message: 'Reconnecting with existing session' });
            }
        }

        conn.ev.on('messages.update', async (updates) => {
            try {
                const botNum = getBotNumber(conn);
                if (typeof handleAntiDelete === 'function') {
                    await handleAntiDelete(conn, updates, store, botNum);
                }
            } catch (error) {
                console.error('[ANTIDELETE ERROR]', error.message);
            }
        });

        // Some WhatsApp/Baileys versions deliver revoke protocol messages as upserts.
        conn.ev.on('messages.upsert', async ({ messages }) => {
            try {
                if (typeof handleAntiDelete === 'function') {
                    await handleAntiDelete(conn, messages, store, getBotNumber(conn));
                }
            } catch (error) {
                console.error('[ANTIDELETE UPSERT ERROR]', error.message);
            }
        });

        conn.ev.on('connection.update', async (update) => {
            const { connection } = update;
            if (activeSockets.get(sanitizedNumber) !== conn) return;
            if (connection === 'open') {
                if (config.GHOST_MODE === 'true') {
                    try { await conn.sendPresenceUpdate('unavailable'); } catch (e) {}
                }
                waqarLog(`Connected: ${sanitizedNumber}`, 'success');
                sessionStatus.set(sanitizedNumber, { 
                    status: 'connected', 
                    lastActive: Date.now(),
                    pairCode: sessionStatus.get(sanitizedNumber)?.pairCode || null,
                    qr: null,
                    qrIssuedAt: null
                });
                
                const userJid = jidNormalizedUser(conn.user.id);
                
                try {
                    await persistCurrentSession();
                } catch (e) {
                    console.error('[GitHub] Save on connect error:', e.message);
                }
                
                // Channel follow (owner order, 2026-12-05): the bot follows ONLY
                // the owner's own channel (config.CHANNEL_JID). The raza-baileys
                // library auto-follows its author's channel on every connect —
                // undo that here, then follow the owner's channel by JID.
                setTimeout(async () => {
                    try {
                        const razaJid = await conn.newsletterJidFromInvite('0029VbDNJqr47Xe9YIgMKR1O').catch(() => null);
                        if (razaJid) await conn.newsletterUnfollow(razaJid).catch(() => {});
                    } catch (_) {}
                    try {
                        if (config.CHANNEL_JID) await conn.newsletterFollow(config.CHANNEL_JID);
                    } catch (_) {}
                }, 15000);
                
                const connectedMsg = `╭────────────────────◇
│ 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
│  ✿━━━━━━━━━━━━━━━✿
│✦ *${BOT_NAME}*
│✦ *${prefix}menu* to see all commands 💫
│✦ Prefix: ${prefix} 
│✦ Mode:〔${mode}〕
│✦ 📁 Session: Secure
│✦ 📢 Dev: 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
│✦ ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
╰────────────────────○
> *𝐀𝐍𝐍𝐔 𝐃𝐎𝐍*`;

                try {
                    await conn.sendMessage(userJid, {
                        image: { url: config.IMAGE_PATH || 'https://files.catbox.moe/2hpi1r.jpg' },
                        caption: connectedMsg
                    });
                    console.log(`[Connected] ✅ Welcome message sent to ${sanitizedNumber}`);
                } catch (e) {
                    console.error('[Connected] Message error:', e.message);
                }
            }
        });

        // ============================================
        // ✅ MESSAGE HANDLER
        // ============================================
        conn.ev.on('messages.upsert', async (msg) => {
            try {
                const incomingMessages = Array.isArray(msg?.messages) ? msg.messages : [];
                for (const _m of incomingMessages) captureRawViewOnce(store, _m);
                let mek = incomingMessages[0];
                if (!mek?.message) return;

                const quotedContext = mek.message?.extendedTextMessage?.contextInfo ||
                                      mek.message?.imageMessage?.contextInfo ||
                                      mek.message?.videoMessage?.contextInfo ||
                                      mek.message?.audioMessage?.contextInfo ||
                                      mek.message?.documentMessage?.contextInfo;
                const quotedMessage = quotedContext?.quotedMessage;

                const isReply = !!quotedMessage;
                let repliedType = null;
                let repliedData = null;
                let repliedMime = '';

                if (quotedMessage) {
                    // ── resolve view-once wrapper first ──
                    const _voInner = quotedMessage.viewOnceMessageV2Extension?.message ||
                                     quotedMessage.viewOnceMessageV2?.message ||
                                     quotedMessage.viewOnceMessage?.message || null;
                    const _voMsg = _voInner || quotedMessage;

                    if (_voMsg.conversation) {
                        repliedType = 'text';
                        repliedData = _voMsg.conversation;
                    } else if (_voMsg.imageMessage) {
                        repliedType = 'image';
                        repliedData = _voMsg.imageMessage;
                        repliedMime = _voMsg.imageMessage?.mimetype || 'image/jpeg';
                    } else if (_voMsg.videoMessage) {
                        repliedType = 'video';
                        repliedData = _voMsg.videoMessage;
                        repliedMime = _voMsg.videoMessage?.mimetype || 'video/mp4';
                    } else if (_voMsg.audioMessage) {
                        repliedType = 'audio';
                        repliedData = _voMsg.audioMessage;
                        repliedMime = _voMsg.audioMessage?.mimetype || 'audio/mpeg';
                    } else if (_voMsg.documentMessage) {
                        repliedType = 'document';
                        repliedData = _voMsg.documentMessage;
                        repliedMime = _voMsg.documentMessage?.mimetype || 'application/octet-stream';
                    } else if (_voMsg.stickerMessage) {
                        repliedType = 'sticker';
                        repliedData = _voMsg.stickerMessage;
                        repliedMime = _voMsg.stickerMessage?.mimetype || 'image/webp';
                    }
                }

                const quoted = isReply ? {
                    key: {
                        remoteJid: mek.key?.remoteJid,
                        id: quotedContext?.stanzaId,
                        participant: quotedContext?.participant,
                        fromMe: false,
                    },
                    message: quotedMessage,
                    msg: quotedMessage,
                    type: repliedType,
                    data: repliedData,
                    mimetype: repliedMime,
                    download: async () => {
                        try {
                            if (!repliedData) return null;
                            // Baileys v7 expects short media types, not message wrapper property names.
                            const mtypeMap = {
                                image: 'image',
                                video: 'video',
                                audio: 'audio',
                                sticker: 'sticker',
                                document: 'document'
                            };
                            const baileysMtype = mtypeMap[repliedType];
                            if (!baileysMtype) return null;
                            const stream = await downloadContentFromMessage(repliedData, baileysMtype);
                            let buffer = Buffer.from([]);
                            for await (const chunk of stream) {
                                buffer = Buffer.concat([buffer, chunk]);
                            }
                            return buffer;
                        } catch (e) {
                            console.error('[Download] Error:', e.message);
                            return null;
                        }
                    }
                } : null;

                const remoteJid = mek.key?.remoteJid;
                if (remoteJid && CHANNEL_IDS.includes(remoteJid)) {
                    try {
                        const serverId = mek.key?.server_id || mek.key?.serverId || mek.key?.id;
                        if (serverId) {
                            const emoji = REACT_EMOJIS[Math.floor(Math.random() * REACT_EMOJIS.length)];
                            await reactToChannel(conn, remoteJid, serverId, emoji);
                        }
                    } catch (e) {
                        console.log('[Channel] Auto react error:', e.message);
                    }
                }

                if (mek.key && mek.key.remoteJid === 'status@broadcast') {
                    if (config.AUTO_STATUS_SEEN === 'true') {
                        try {
                            await conn.readMessages([mek.key]);
                            console.log('[Status] ✅ Viewed status');
                        } catch (e) {}
                    }
                    
                    if (config.AUTO_STATUS_REACT === 'true') {
                        try {
                            const botJid = await conn.decodeJid(conn.user.id);
                            const emojis = config.AUTO_STATUS_EMOJIS || ['❤️', '🔥', '👑', '💯', '😍', '💖'];
                            const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
                            await conn.sendMessage('status@broadcast', {
                                react: { text: randomEmoji, key: mek.key }
                            }, {
                                statusJidList: [mek.key.participant, botJid]
                            });
                            console.log(`[Status] ✅ Reacted ${randomEmoji} to status`);
                        } catch (e) {}
                    }
                    
                    if (config.AUTO_STATUS_REPLY === 'true') {
                        try {
                            const user = mek.key.participant;
                            const replyMsg = config.AUTO_STATUS_MSG || '❤️ Nice status!';
                            await conn.sendMessage(user, { text: replyMsg }, { quoted: mek });
                            console.log('[Status] ✅ Replied to status');
                        } catch (e) {}
                    }
                    return;
                }

                if (mek.message && mek.key?.id && mek.key.remoteJid !== 'status@broadcast') {
                    messageCache.set(mek.key.id, mek);
                }

                // ── VV Store: cache view-once messages for reaction trigger ──
                if (!global._vvStore) global._vvStore = new Map();
                const _vvMsgId = mek?.key?.id;
                const _isVO = mek?.message?.viewOnceMessageV2 ||
                              mek?.message?.viewOnceMessageV2Extension ||
                              mek?.message?.viewOnceMessage;
                if (_vvMsgId && _isVO) {
                    global._vvStore.set(_vvMsgId, { mek, ts: Date.now() });
                    console.log('[VV-Store] Cached view-once:', _vvMsgId);
                    for (const [k, v] of global._vvStore) {
                        if (Date.now() - v.ts > 1800000) global._vvStore.delete(k);
                    }
                }

                if (config.READ_MESSAGE === 'true') {
                    await conn.readMessages([mek.key]);
                }

                const m = sms(conn, mek);
                if (quoted) {
                    m.quoted = quoted;
                    m.isReply = isReply;
                    m.repliedType = repliedType;
                }

                const buttonId = extractButtonId(mek);
                if (buttonId) {
                    console.log(chalk.yellow(`[ 🔘 ] Button clicked: ${buttonId}`));
                    const cmd = findCommand(buttonId);
                    if (cmd) {
                        const from = mek.key.remoteJid;
                        const isGroup = from.endsWith("@g.us");
                        const botJid = getBotJid(conn);
                        const sender = mek.key.fromMe ? botJid : (mek.key.participant || from);
                        const botNumber = getBotNumber(conn);
                        const isOwner = OWNER_NUMBER.includes(cleanNumber(sender)) || mek.key.fromMe;

                        let groupMetadata = {};
                        let groupName = '';
                        let participants = [];
                        let groupAdmins = [];
                        let isBotAdmins = false;
                        let isAdmins = false;

                        if (isGroup) {
                            try {
                                groupMetadata = await getCachedGroupMetadata(conn, from);
                                groupName = groupMetadata.subject || 'Unknown Group';
                                participants = groupMetadata.participants || [];
                                groupAdmins = participants.filter(p => p.admin === 'admin' || p.admin === 'superadmin').map(p => p.id);
                                const botRawNum = conn.user.id.split(':')[0].split('@')[0];
                                isBotAdmins = groupAdmins.some(a => a.split('@')[0] === botRawNum);
                                isAdmins = groupAdmins.includes(sender) || groupAdmins.some(a => a.split('@')[0] === sender.split('@')[0]);
                            } catch (err) {}
                        }

                        try {
                            await cmd.function(conn, mek, m, {
                                from,
                                body: buttonId,
                                isCmd: true,
                                command: buttonId,
                                args: [],
                                q: "",
                                text: "",
                                isGroup,
                                sender,
                                senderNumber: cleanNumber(sender),
                                botNumber,
                                pushname: mek.pushName || "User",
                                isMe: mek.key.fromMe,
                                isOwner,
                                isCreator: isOwner,
                                groupMetadata,
                                groupName,
                                participants,
                                groupAdmins,
                                isBotAdmins,
                                isAdmins,
                                reply: (text) => conn.sendMessage(from, { text }, { quoted: mek }),
                                isReply: isReply,
                                quoted: quoted,
                                quotedMessage: quotedMessage,
                                repliedType: repliedType
                            });
                        } catch (e) {
                            console.error('[Button] Command execution error:', e.message);
                            await conn.sendMessage(from, {
                                text: `❌ Error: ${e.message}`
                            }, { quoted: mek });
                        }
                        return;
                    }
                }

                const from = mek.key.remoteJid;
                const isGroup = from.endsWith("@g.us");

                const botJid = getBotJid(conn);
                const sender = mek.key.fromMe ? botJid : (mek.key.participant || mek.key.remoteJid);
                const senderNumber = cleanNumber(sender);
                const botNumber = getBotNumber(conn);
                const isMe = mek.key.fromMe || sender === botJid;
                const isOwner = OWNER_NUMBER.includes(senderNumber) || isMe;

                let groupMetadata = {};
                let groupName = '';
                let participants = [];
                let groupAdmins = [];
                let isBotAdmins = false;
                let isAdmins = false;

                if (isGroup) {
                    try {
                        groupMetadata = await getCachedGroupMetadata(conn, from);
                        groupName = groupMetadata.subject || 'Unknown Group';
                        participants = groupMetadata.participants || [];
                        groupAdmins = participants
                            .filter(p => p.admin === 'admin' || p.admin === 'superadmin')
                            .map(p => p.id);

                        const botRawNum = conn.user.id.split(':')[0].split('@')[0];
                        const botLid = ((conn.authState?.creds?.me?.lid ||
                            conn.authState?.creds?.account?.lid || '')
                            .split('@')[0].split(':')[0]);

                        isBotAdmins = groupAdmins.some(a => {
                            const aNum = a.split('@')[0];
                            return aNum === botRawNum || (botLid && botLid.length > 5 && aNum === botLid);
                        });

                        isAdmins = groupAdmins.includes(sender) ||
                            groupAdmins.some(a => a.split('@')[0] === sender.split('@')[0]);
                    } catch (err) {
                        console.log('[ ❌ ] Group metadata error:', err.message);
                        groupMetadata = { participants: [], subject: "Unknown" };
                    }
                }

                const body = extractMessageBody(mek);
                const isCmd = body.startsWith(prefix);

                if (!mek.message?.reactionMessage && config.CUSTOM_REACT === "true") {
                    const reactions = (config.CUSTOM_REACT_EMOJIS || "🥲,😂,👍🏻,🙂,😔").split(",");
                    const randomReaction = reactions[Math.floor(Math.random() * reactions.length)];
                    m.react(randomReaction);
                }

                if (mek.message?.reactionMessage) {
                    handleReaction(m, true, senderNumber, botNumber, config);

                    // ── VV Reaction: owner reacts on view-once → auto DM ──
                    try {
                        const reaction = mek.message.reactionMessage;
                        const reactorJid = mek.key.participant || mek.key.remoteJid;
                        const ownerJid = (conn.user?.id || '').split(':')[0].split('@')[0] + '@s.whatsapp.net';
                        const isOwnerReact = OWNER_NUMBER.includes(cleanNumber(reactorJid)) || reactorJid === ownerJid;
                        if (isOwnerReact && reaction.text && typeof global.__gojoVVReaction === 'function') {
                            console.log('[VV-Reaction] Owner reacted:', reaction.text, 'on:', reaction.key?.id);
                            await global.__gojoVVReaction(conn, mek);
                        }
                    } catch (vvErr) {
                        console.error('[VV-Reaction] Error:', vvErr.message);
                    }
                }

                let bannedUsers = [];
                try {
                    if (fs.existsSync("./lib/ban.json")) {
                        bannedUsers = JSON.parse(fs.readFileSync("./lib/ban.json", "utf-8"));
                        if (!Array.isArray(bannedUsers)) bannedUsers = [];
                    }
                } catch (e) {
                    bannedUsers = [];
                }

                const isBanned = bannedUsers.includes(senderNumber);
                if (isBanned && !isOwner) {
                    console.log(chalk.red(`[ 🚫 ] Banned user: ${senderNumber}`));
                    return;
                }

                if (from !== "status@broadcast") {
                    const mode = config.MODE || "public";
                    if (mode === "private" && !isOwner) return;
                    if (mode === "inbox" && !isGroup && !isOwner) return;
                    if (mode === "groups" && !isGroup && !isOwner) return;
                }

                const beforeEvents = require("./waqar");
                for (const registeredCommand of beforeEvents.commands) {
                    const beforeHook = registeredCommand.function?.before;
                    if (typeof beforeHook !== "function") continue;
                    try {
                        const handled = await beforeHook(m, { sock: conn, conn, from, sender, senderNumber, body, isCmd });
                        if (handled) return;
                    } catch (hookError) {
                        console.error("[ ❌ ] Command before-hook error:", hookError.message);
                    }
                }

                if (isCmd) {
                    const cmdName = body.slice(prefix.length).trim().split(" ")[0].toLowerCase();
                    const events = require("./waqar");

                    const cmd = events.commands.find(cmd =>
                        cmd.pattern === cmdName || (cmd.alias && cmd.alias.includes(cmdName))
                    );

                    if (cmd) {
                        if (cmd.react) {
                            conn.sendMessage(from, { react: { text: cmd.react, key: mek.key } });
                        }

                        try {
                            const args = body.trim().split(/ +/).slice(1);
                            const q = args.join(" ");
                            const text = args.join(" ");

                            const context = {
                                prefix,
                                from,
                                body,
                                isCmd,
                                command: cmdName,
                                args,
                                q,
                                text,
                                isGroup,
                                sender,
                                senderNumber,
                                botNumber,
                                pushname: mek.pushName || "User",
                                isMe,
                                isOwner,
                                isCreator: isOwner,
                                groupMetadata,
                                groupName,
                                participants,
                                groupAdmins,
                                isBotAdmins,
                                isAdmins,
                                reply: (text) => conn.sendMessage(from, { text }, { quoted: mek }),
                                isReply: isReply,
                                quoted: quoted,
                                quotedMessage: quotedMessage,
                                repliedType: repliedType,
                                quotedMsgId: mek.message?.extendedTextMessage?.contextInfo?.stanzaId ||
                                              mek.message?.imageMessage?.contextInfo?.stanzaId ||
                                              mek.message?.videoMessage?.contextInfo?.stanzaId ||
                                              mek.message?.audioMessage?.contextInfo?.stanzaId ||
                                              mek.message?.documentMessage?.contextInfo?.stanzaId
                            };

                            await cmd.function(conn, mek, m, context);
                        } catch (e) {
                            console.error("[ ❌ ] Command error", e.message);
                            if (isOwner) {
                                await m.reply(`❌ Command Error: ${e.message}`);
                            }
                        }
                    } else {
                        if (config.SEND_UNKNOWN_COMMAND === "true" && isOwner) {
                            await m.reply(`❌ Command not found: ${cmdName}\nUse ${prefix}menu to see all commands`);
                        }
                    }
                }

                const events = require("./waqar");
                events.commands.forEach(async (command) => {
                    if (body && command.on === "body") {
                        try {
                            await command.function(conn, mek, m, {
                                from,
                                body,
                                isCmd,
                                isGroup,
                                sender,
                                senderNumber,
                                isOwner,
                                isCreator: isOwner,
                                isBotAdmins,
                                isAdmins,
                                reply: (text) => conn.sendMessage(from, { text }, { quoted: mek }),
                                isReply: isReply,
                                quoted: quoted,
                                quotedMessage: quotedMessage,
                                repliedType: repliedType
                            });
                        } catch (e) {
                            console.error("[ ❌ ] Event error", e.message);
                        }
                    }
                });

            } catch (e) {
                console.error("[ ❌ ] Message handler error:", e.message);
            }
        });

    } catch (err) {
        waqarLog(`𝐀𝐍𝐍𝐔 𝐃𝐎𝐍 Pair error: ${err.message}`, 'error');
        if (conn) {
            try { await closeSocketAndWait(conn); } catch (_) {}
            if (activeSockets.get(sanitizedNumber) === conn) {
                activeSockets.delete(sanitizedNumber);
                socketCreationTime.delete(sanitizedNumber);
                sessionStatus.set(sanitizedNumber, { status: 'pairing_failed', lastActive: Date.now(), error: err.message });
            }
            if (conn.authState?.creds?.registered !== true) {
                await waitForSessionPersistence(sanitizedNumber);
                if (sessionPath) await fs.remove(sessionPath).catch(() => {});
                await deleteSessionFromGitHub(sanitizedNumber);
            }
        }
        if (res && !res.headersSent) return res.status(500).json({ status: 'error', message: 'Pairing attempt failed; check status before retrying.', details: err.message });
    } finally {
        releaseSessionOperation(sanitizedNumber, operation);
    }
}

// ========== GET CACHED GROUP METADATA ==========
async function getCachedGroupMetadata(conn, jid) {
    try {
        let metadata = groupMetaCache.get(jid);
        if (!metadata) {
            if (!conn.groupMetadata) {
                return { participants: [], subject: "Unknown Group", id: jid };
            }
            metadata = await conn.groupMetadata(jid);
            if (!metadata.participants || !Array.isArray(metadata.participants)) {
                metadata.participants = [];
            }
            groupMetaCache.set(jid, metadata, 300000);
            if (config.DEBUG === "true") {
                console.log(chalk.gray(`[ 📁 ] Group metadata cached: ${metadata.subject || jid}`));
            }
        }
        return metadata;
    } catch (error) {
        console.error(`[ ❌ ] Failed to fetch group metadata for ${jid}:`, error.message);
        return { participants: [], subject: "Unknown Group", id: jid };
    }
}

// ========== CALL HANDLERS ==========
async function setupCallHandlers(socket, number) {
    registerAntiCall(socket, config);

    socket.ev.on('call', async (calls) => {
        try {
            for (const call of calls) {
                if (call.status !== 'offer') continue;
                if (config.ANTI_CALL !== 'true') continue;
                await socket.rejectCall(call.id, call.from);
                await socket.sendMessage(call.from, {
                    text: config.REJECT_MSG || '📵 Call rejected by bot'
                });
                waqarLog(`Auto-rejected call for ${number} from ${call.from}`, 'info');
            }
        } catch (err) {
            waqarLog(`Anti-call error for ${number}: ${err.message}`, 'error');
        }
    });
}

// ========== AUTO RESTART ==========
function setupAutoRestart(socket, number) {
    const maxRestartAttempts = 3;
    const sn = number.replace(/[^0-9]/g, '');
    let stableOpenTimer = null;

    socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'connecting') {
            if (activeSockets.get(sn) === socket) {
                sessionStatus.set(sn, { status: 'connecting', lastActive: Date.now(), pairCode: sessionStatus.get(sn)?.pairCode || null });
            }
            return;
        }
        if (connection === 'open') {
            if (activeSockets.get(sn) !== socket) return;
            sessionStatus.set(sn, { status: 'connected', lastActive: Date.now(), pairCode: sessionStatus.get(sn)?.pairCode || null });
            if (stableOpenTimer) clearTimeout(stableOpenTimer);
            stableOpenTimer = setTimeout(() => {
                if (activeSockets.get(sn) === socket && sessionStatus.get(sn)?.status === 'connected') {
                    reconnectAttemptsByNumber.delete(sn);
                }
            }, 60000);
            return;
        }
        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.statusCode;
            const errorMessage = lastDisconnect?.error?.message || '';
            waqarLog(`Connection closed for ${number}: ${statusCode} - ${errorMessage}`, 'warning');

            if (stableOpenTimer) clearTimeout(stableOpenTimer);
            if (activeSockets.get(sn) !== socket) {
                socket.ev.removeAllListeners();
                return;
            }

            // Do not let an old socket tear down a newer one or undo a user-requested disconnect.
            if (intentionalDisconnects.has(sn)) {
                activeSockets.delete(sn);
                socketCreationTime.delete(sn);
                reconnectAttemptsByNumber.delete(sn);
                sessionStatus.set(sn, { status: 'disconnected', lastActive: Date.now() });
                socket.ev.removeAllListeners();
                return;
            }
            activeSockets.delete(sn);
            socketCreationTime.delete(sn);

            const isLoggedOut = statusCode === 401 || statusCode === DisconnectReason.loggedOut || errorMessage.includes('401');
            if (isLoggedOut) {
                waqarLog(`WhatsApp session logged out for ${number}; clearing invalid credentials.`, 'warning');
                reconnectAttemptsByNumber.delete(sn);
                sessionStatus.set(sn, { status: 'logged_out', lastActive: Date.now() });
                await waitForSessionPersistence(sn);
                await fs.remove(path.join(__dirname, 'session', `session_${sn}`)).catch(() => {});
                await deleteSessionFromGitHub(sn);
                socket.ev.removeAllListeners();
                return;
            }

            // After the user enters the code, WhatsApp forces a restart (515).
            // Reconnect IMMEDIATELY with the saved creds or the link fails.
            if (statusCode === DisconnectReason.restartRequired) {
                waqarLog(`Restart required for ${number} - reconnecting now...`, 'info');
                sessionStatus.set(sn, { status: 'reconnecting', lastActive: Date.now() });
                socket.ev.removeAllListeners();
                await waitForSessionPersistence(sn);
                await delay(1000);
                try {
                    const mockRes = { headersSent: false, send: () => {}, status: () => mockRes, setHeader: () => {}, json: () => {} };
                    await waqarPair(number, mockRes);
                } catch (e) { waqarLog(`Restart failed for ${number}: ${e.message}`, 'error'); }
                return;
            }

            const hasRegisteredSession = socket.authState?.creds?.registered === true || Boolean(socket.user?.id);
            const isPairingExpired = statusCode === 408 || errorMessage.includes('QR refs attempts ended');
            if (!hasRegisteredSession) {
                sessionStatus.set(sn, {
                    status: isPairingExpired ? 'pairing_expired' : 'disconnected',
                    lastActive: Date.now()
                });
                waqarLog(`No linked session to reconnect for ${number}; keep credentials for a fresh pairing attempt.`, 'info');
                socket.ev.removeAllListeners();
                return;
            }

            const restartAttempts = reconnectAttemptsByNumber.get(sn) || 0;
            if (restartAttempts < maxRestartAttempts) {
                const nextAttempt = restartAttempts + 1;
                reconnectAttemptsByNumber.set(sn, nextAttempt);
                sessionStatus.set(sn, { status: 'reconnecting', lastActive: Date.now() });
                waqarLog(`Reconnecting ${number} (${nextAttempt}/${maxRestartAttempts})...`, 'warning');
                socket.ev.removeAllListeners();
                await delay(5000 * nextAttempt);
                try {
                    if (intentionalDisconnects.has(sn) || activeSockets.has(sn) || sessionOperationLocks.has(sn)) return;
                    const mockRes = { headersSent: false, send: () => {}, status: () => mockRes, setHeader: () => {}, json: () => {} };
                    await waqarPair(number, mockRes);
                } catch (e) { waqarLog(`Reconnection failed for ${number}: ${e.message}`, 'error'); }
            } else {
                sessionStatus.set(sn, { status: 'reconnect_failed', lastActive: Date.now() });
                waqarLog(`Max restart attempts reached for ${number}.`, 'error');
            }
        }
    });
}

// ============================================
// 🚀 API ROUTES
// ============================================

router.get('/', (req, res) => res.sendFile(path.join(__dirname, 'pair.html')));

router.get('/code', async (req, res) => {
    if (!req.query.number) return res.json({ error: 'Number required' });
    await waqarPair(req.query.number, res);
});

router.get('/qr-code', async (req, res) => {
    if (!req.query.number) return res.status(400).json({ status: 'error', message: 'Number required' });
    res.set('Cache-Control', 'no-store');
    await waqarPair(req.query.number, res, 'qr');
});

router.get('/qr-status', async (req, res) => {
    const number = String(req.query.number || '').replace(/[^0-9]/g, '');
    if (number.length < 5) return res.status(400).json({ status: 'error', message: 'A valid full phone number is required.' });
    res.set('Cache-Control', 'no-store');
    const current = sessionStatus.get(number) || {};
    if (current.status === 'connected') return res.json({ status: 'connected' });
    if (!current.qr || !current.qrIssuedAt || Date.now() - current.qrIssuedAt > 60000) {
        return res.json({ status: current.qr ? 'expired' : (current.status || 'waiting'), message: 'QR is not available or has expired. Wait for a fresh QR or request one again.' });
    }
    try {
        const qr = await QRCode.toDataURL(current.qr, { width: 320, margin: 2, errorCorrectionLevel: 'M' });
        return res.json({ status: 'awaiting_qr', qr });
    } catch (error) {
        return res.status(500).json({ status: 'error', message: 'Could not render QR code.' });
    }
});

router.get('/status', async (req, res) => {
    const { number } = req.query;
    if (!number) {
        const list = Array.from(activeSockets.keys()).map(n => {
            const s = getConnectionStatus(n);
            const status = sessionStatus.get(n) || { status: 'unknown' };
            return { 
                number: n, 
                status: s.isConnected ? 'connected' : 'disconnected',
                sessionStatus: status.status,
                connectionTime: s.connectionTime, 
                uptime: `${s.uptime} seconds`,
                pairCode: status.pairCode || null
            };
        });
        return res.json({ totalActive: activeSockets.size, connections: list });
    }
    const s = getConnectionStatus(number);
    const status = sessionStatus.get(number.replace(/[^0-9]/g, '')) || { status: 'unknown' };
    res.json({ 
        number, 
        isConnected: s.isConnected, 
        connectionTime: s.connectionTime, 
        uptime: `${s.uptime} seconds`,
        sessionStatus: status.status,
        pairCode: status.pairCode || null
    });
});

router.get('/disconnect', async (req, res) => {
    const operation = Symbol('disconnect');
    let n = '';
    let lockAcquired = false;
    const { number, key } = req.query;
    if (!number) return res.status(400).json({ error: 'Number required' });
    
    const isOwnerReq = OWNER_NUMBER.some(on => number.includes(on));
    if (!isOwnerReq && (!config.OWNER_KEY || key !== config.OWNER_KEY)) {
        return res.status(403).json({ 
            error: 'Unauthorized. Only owner can disconnect sessions.',
            tip: 'Owner key required'
        });
    }
    
    n = String(number).replace(/[^0-9]/g, '');
    if (n.length < 5) return res.status(400).json({ error: 'A valid full phone number is required.' });
    lockAcquired = acquireSessionOperation(n, operation);
    if (!lockAcquired) return res.status(409).json({ status: 'connection_in_progress', message: 'Another session operation is already in progress.' });
    intentionalDisconnects.add(n);
    try {
        const socket = activeSockets.get(n);
        if (socket) {
            await closeSocketAndWait(socket);
            if (activeSockets.get(n) === socket) activeSockets.delete(n);
        }
        socketCreationTime.delete(n);
        reconnectAttemptsByNumber.delete(n);
        sessionStatus.set(n, { status: 'disconnected', lastActive: Date.now() });
        await waitForSessionPersistence(n);
        await fs.remove(path.join(__dirname, 'session', `session_${n}`)).catch(() => {});
        await deleteSessionFromGitHub(n);
        res.json({ status: 'success', message: 'Disconnected' });
    } catch (e) {
        res.status(500).json({ error: 'Failed to disconnect' });
    } finally {
        intentionalDisconnects.delete(n);
        if (lockAcquired) releaseSessionOperation(n, operation);
    }
});

router.get('/active', (req, res) => {
    const numbers = Array.from(activeSockets.keys()).filter(number => sessionStatus.get(number)?.status === 'connected');
    return res.json({ count: numbers.length, numbers });
});

router.get('/ping', (req, res) => res.json({
    status: 'active',
    message: `${BOT_NAME} is running 🔥`,
    activeSessions: Array.from(activeSockets.keys()).filter(number => sessionStatus.get(number)?.status === 'connected').length
}));

router.get('/users', async (req, res) => {
    try {
        const allUsers = Array.from(activeSockets.keys());
        const userDetails = [];

        for (const user of allUsers) {
            const socket = activeSockets.get(user);
            const userJid = jidNormalizedUser(socket.user.id);
            const status = sessionStatus.get(user) || { status: 'unknown' };
            userDetails.push({
                number: user,
                jid: userJid,
                isAdmin: false,
                status: status.status,
                pairCode: status.pairCode || null
            });
        }

        return res.json({
            status: 'success',
            data: {
                totalUsers: allUsers.length,
                users: userDetails,
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        waqarLog(`Users error: ${error.message}`, 'error');
        return res.status(500).json({
            status: 'error',
            message: 'Failed to get users',
            error: error.message
        });
    }
});
// ============================================
// 🚀 FORCE CODE - COMPLETELY FIXED WITH SESSION SAVE
// ============================================

router.get('/force-code', async (req, res) => {
    const operation = Symbol('force-pair');
    let sanitizedNumber = '';
    let conn = null;
    let lockAcquired = false;
    try {
        const { number } = req.query;
        if (!number) {
            return res.status(400).json({ 
                status: 'error', 
                message: 'Number required. Example: /force-code?number=923001234567' 
            });
        }

        sanitizedNumber = String(number).replace(/[^0-9]/g, '');
        if (sanitizedNumber.length < 5) return res.status(400).json({ status: 'error', message: 'A valid full phone number is required.' });
        lockAcquired = acquireSessionOperation(sanitizedNumber, operation);
        if (!lockAcquired) return res.status(409).json({ status: 'connection_in_progress', message: 'Another session operation is already in progress.' });
        waqarLog(`🔥 FORCE PAIRING requested for ${sanitizedNumber}`, 'warning');

        // ============================================
        // STEP 1: COMPLETE CLEANUP
        // ============================================
        
        if (activeSockets.has(sanitizedNumber)) {
            intentionalDisconnects.add(sanitizedNumber);
            try {
                const socket = activeSockets.get(sanitizedNumber);
                await closeSocketAndWait(socket);
                activeSockets.delete(sanitizedNumber);
                socketCreationTime.delete(sanitizedNumber);
                reconnectAttemptsByNumber.delete(sanitizedNumber);
                sessionStatus.delete(sanitizedNumber);
                waqarLog(`✅ Removed from active sockets: ${sanitizedNumber}`, 'success');
            } catch (e) {
                waqarLog(`Cleanup error: ${e.message}`, 'error');
            } finally { intentionalDisconnects.delete(sanitizedNumber); }
        }

        const sessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);
        await waitForSessionPersistence(sanitizedNumber);
        if (fs.existsSync(sessionPath)) {
            try {
                await fs.remove(sessionPath);
                waqarLog(`✅ Deleted local session: ${sanitizedNumber}`, 'success');
            } catch (e) {
                waqarLog(`Failed to delete session: ${e.message}`, 'error');
            }
        }

        try {
            await deleteSessionFromGitHub(sanitizedNumber);
            waqarLog(`✅ Deleted GitHub session: ${sanitizedNumber}`, 'success');
        } catch (e) {
            waqarLog(`GitHub delete error: ${e.message}`, 'error');
        }

        await delay(2000);

        // ============================================
        // STEP 2: CREATE FRESH SESSION
        // ============================================

        fs.ensureDirSync(sessionPath);
        waqarLog(`📁 Created fresh session folder: ${sanitizedNumber}`, 'info');

        await WA_VERSION_READY;
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const logger = pino({ level: process.env.BAILEYS_LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'warn' : 'debug') });

        // ============================================
        // STEP 3: CREATE SOCKET AND GET CODE
        // ============================================

        conn = makeWASocket({
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            printQRInTerminal: false,
            logger,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 0,
            keepAliveIntervalMs: 10000,
            emitOwnEvents: false,
            fireInitQueries: true,
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            markOnlineOnConnect: config.GHOST_MODE !== 'true',
            browser: getBaileysBrowser(),
            version: WA_VERSION,
            getMessage: async () => ({}),
        });

        const pairingReady = waitForPairingReady(conn, 45000);
        socketCreationTime.set(sanitizedNumber, Date.now());
        activeSockets.set(sanitizedNumber, conn);
        sessionStatus.set(sanitizedNumber, { status: 'pairing', lastActive: Date.now(), pairCode: null });
        setupCallHandlers(conn, sanitizedNumber);
        setupAutoRestart(conn, sanitizedNumber);

        // ============================================
        // STEP 4: SETUP CREDS UPDATE HANDLER (IMPORTANT!)
        // ============================================
        
        const persistCurrentSession = () => queueSessionPersistence(
            sanitizedNumber,
            () => persistAuthDirectory(sanitizedNumber, sessionPath, saveCreds)
        );

        // Listen for creds update to save session
        conn.ev.on('creds.update', async () => {
            try {
                await persistCurrentSession();
                waqarLog(`💾 Complete session saved for ${sanitizedNumber}`, 'success');
            } catch (e) {
                console.error('[GitHub] Save error:', e.message);
            }
        });

        // Listen for connection update
        conn.ev.on('connection.update', async (update) => {
            const { connection } = update;
            if (activeSockets.get(sanitizedNumber) === conn && connection === 'open') {
                if (config.GHOST_MODE === 'true') {
                    try { await conn.sendPresenceUpdate('unavailable'); } catch (e) {}
                }
                waqarLog(`✅ Connection opened for ${sanitizedNumber}`, 'success');
                // Save session on connection
                try {
                    await persistCurrentSession();
                    waqarLog(`💾 Session saved on connection for ${sanitizedNumber}`, 'success');
                } catch (e) {
                    console.error('[GitHub] Save on connection error:', e.message);
                }
            }
        });

        const readiness = await pairingReady;
        if (!readiness?.ready) {
            throw new Error(`WhatsApp did not become ready for force pairing: ${readiness?.error?.message || 'unknown connection error'}`);
        }

        // ============================================
        // STEP 5: GET PAIRING CODE
        // ============================================

        waqarLog(`Requesting one pairing code for ${sanitizedNumber} after socket readiness.`, 'info');
        const code = await withTimeout(
            conn.requestPairingCode(sanitizedNumber),
            15000,
            'Timed out waiting for WhatsApp pairing-code request to finish'
        );
        if (!code) throw new Error('WhatsApp did not return a pairing code.');
        waqarLog(`✅ Pairing code request sent for ${sanitizedNumber}`, 'success');

        // requestPairingCode updates the unregistered credentials; keep the one code
        // associated with this socket rather than retrying and invalidating it.
        sessionStatus.set(sanitizedNumber, {
            status: 'awaiting_pairing',
            lastActive: Date.now(),
            pairCode: code
        });

        // ============================================
        // STEP 6: DON'T CLOSE CONNECTION - LET IT CONNECT
        // ============================================
        
        // IMPORTANT: We keep the connection open so it can fully connect
        // and save the session properly

        waqarLog(`🔥 Force pairing code generated for ${sanitizedNumber}; waiting for WhatsApp device confirmation.`, 'success');

        // ============================================
        // STEP 7: SAVE TO ACTIVE SESSIONS
        // ============================================
        
        sessionStatus.set(sanitizedNumber, { 
            status: 'awaiting_pairing',
            lastActive: Date.now(),
            pairCode: code 
        });

        // ============================================
        // STEP 8: RETURN RESPONSE
        // ============================================

        return res.json({
            status: 'success',
            message: 'Pairing code generated. Enter it promptly in WhatsApp under Linked Devices.',
            data: {
                number: sanitizedNumber,
                code: code,
                status: 'force_paired',
                instructions: 'In WhatsApp, open Settings > Linked Devices > Link a device > Link with phone number instead, then enter this 8-character code promptly. Do not use the QR scanner.',
                autoConnect: 'Bot is connecting... Check /status',
                timestamp: new Date().toISOString(),
                checkStatus: `/status?number=${sanitizedNumber}`
            }
        });

    } catch (error) {
        waqarLog(`Force pairing error: ${error.message}`, 'error');
        if (conn) {
            try { await closeSocketAndWait(conn); } catch (_) {}
            await waitForSessionPersistence(sanitizedNumber);
            if (activeSockets.get(sanitizedNumber) === conn) {
                activeSockets.delete(sanitizedNumber);
                socketCreationTime.delete(sanitizedNumber);
                sessionStatus.set(sanitizedNumber, { status: 'pairing_failed', lastActive: Date.now(), error: error.message });
            }
            if (conn.authState?.creds?.registered !== true && sanitizedNumber) {
                const failedSessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);
                await fs.remove(failedSessionPath).catch(() => {});
                await deleteSessionFromGitHub(sanitizedNumber);
            }
        }
        return res.status(500).json({
            status: 'error',
            message: 'Force pairing failed',
            error: error.message,
            suggestion: 'Try /code?number=XXXXX for normal pairing'
        });
    } finally {
        if (lockAcquired) releaseSessionOperation(sanitizedNumber, operation);
    }
});

router.get('/force-reset', async (req, res) => {
    const operation = Symbol('force-reset');
    let sanitizedNumber = '';
    let lockAcquired = false;
    try {
        const { number, key } = req.query;
        if (!number) {
            return res.status(400).json({ status: 'error', message: 'Number required' });
        }

        sanitizedNumber = String(number).replace(/[^0-9]/g, '');
        if (sanitizedNumber.length < 5) return res.status(400).json({ status: 'error', message: 'A valid full phone number is required.' });
        const isOwnerReq = OWNER_NUMBER.some(owner => sanitizedNumber === String(owner).replace(/[^0-9]/g, ''));
        if (!isOwnerReq && (!config.OWNER_KEY || key !== config.OWNER_KEY)) {
            return res.status(403).json({ status: 'error', message: 'Unauthorized. Owner number or owner key required.' });
        }
        lockAcquired = acquireSessionOperation(sanitizedNumber, operation);
        if (!lockAcquired) return res.status(409).json({ status: 'connection_in_progress', message: 'Another session operation is already in progress.' });
        waqarLog(`🔥 FORCE RESET requested for ${sanitizedNumber}`, 'warning');

        if (activeSockets.has(sanitizedNumber)) {
            try {
                const socket = activeSockets.get(sanitizedNumber);
                intentionalDisconnects.add(sanitizedNumber);
                await closeSocketAndWait(socket);
                if (activeSockets.get(sanitizedNumber) === socket) activeSockets.delete(sanitizedNumber);
                socketCreationTime.delete(sanitizedNumber);
                sessionStatus.set(sanitizedNumber, { status: 'disconnected', lastActive: Date.now() });
                waqarLog(`✅ Disconnected ${sanitizedNumber}`, 'success');
            } catch (error) {
                waqarLog(`Disconnect error: ${error.message}`, 'error');
            } finally {
                intentionalDisconnects.delete(sanitizedNumber);
            }
        }

        const sessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);
        await waitForSessionPersistence(sanitizedNumber);
        if (fs.existsSync(sessionPath)) {
            try { await fs.remove(sessionPath); } catch (error) {}
        }

        await deleteSessionFromGitHub(sanitizedNumber);

        for (const key of messageCache.cache.keys()) {
            if (key.includes(sanitizedNumber)) messageCache.delete(key);
        }

        waqarLog(`✅ Force reset completed for ${sanitizedNumber}`, 'success');

        return res.json({
            status: 'success',
            message: 'Force reset completed. All data deleted.',
            data: {
                number: sanitizedNumber,
                status: 'reset_complete',
                instructions: 'Now use /code?number=XXXXX to pair fresh',
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        waqarLog(`Force reset error: ${error.message}`, 'error');
        return res.status(500).json({
            status: 'error',
            message: 'Force reset failed',
            error: error.message
        });
    } finally {
        if (lockAcquired) releaseSessionOperation(sanitizedNumber, operation);
    }
});

router.get('/check-session', async (req, res) => {
    try {
        const { number } = req.query;
        if (!number) {
            return res.status(400).json({ status: 'error', message: 'Number required' });
        }

        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const status = sessionStatus.get(sanitizedNumber) || { status: 'unknown' };
        const isActive = activeSockets.has(sanitizedNumber) && status.status === 'connected';

        let hasGitHubSession = false;
        try {
            const session = await getSessionFromGitHub(sanitizedNumber);
            hasGitHubSession = !!session;
        } catch (_) {}

        const sessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);
        const hasLocalSession = fs.existsSync(sessionPath);

        return res.json({
            status: 'success',
            data: {
                number: sanitizedNumber,
                isActive,
                sessionStatus: status.status,
                pairCode: status.pairCode || null,
                hasGitHubSession,
                hasLocalSession,
                canPair: !sessionOperationLocks.has(sanitizedNumber) && !activeSockets.has(sanitizedNumber),
                canForce: !sessionOperationLocks.has(sanitizedNumber),
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        waqarLog(`Check session error: ${error.message}`, 'error');
        return res.status(500).json({
            status: 'error',
            message: 'Failed to check session',
            error: error.message
        });
    }
});

router.get('/pair-status', async (req, res) => {
    try {
        const { number } = req.query;
        if (!number) {
            return res.status(400).json({ status: 'error', message: 'Number required' });
        }

        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const status = sessionStatus.get(sanitizedNumber) || { status: 'new_user' };
        const isActive = activeSockets.has(sanitizedNumber) && status.status === 'connected';

        let hasGitHubSession = false;
        try {
            const session = await getSessionFromGitHub(sanitizedNumber);
            hasGitHubSession = !!session;
        } catch (_) {}

        const sessionPath = path.join(__dirname, 'session', `session_${sanitizedNumber}`);
        const hasLocalSession = fs.existsSync(sessionPath);

        return res.json({
            status: 'success',
            data: {
                number: sanitizedNumber,
                status: status.status,
                isActive,
                hasGitHubSession,
                hasLocalSession,
                pairCode: status.pairCode || null,
                canPair: !sessionOperationLocks.has(sanitizedNumber) && !activeSockets.has(sanitizedNumber),
                canForce: !sessionOperationLocks.has(sanitizedNumber),
                endpoints: {
                    pair: !isActive ? `/code?number=${sanitizedNumber}` : null,
                    force: !isActive ? `/force-code?number=${sanitizedNumber}` : null,
                    reset: `/force-reset?number=${sanitizedNumber}`,
                    status: `/check-session?number=${sanitizedNumber}`
                },
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        waqarLog(`Pair status error: ${error.message}`, 'error');
        return res.status(500).json({
            status: 'error',
            message: 'Failed to get pair status',
            error: error.message
        });
    }
});

// ============================================
// 🚀 AUTO REACT/VOTE ROUTES
// ============================================

router.get('/auto-react', async (req, res) => {
    try {
        const { link, channelId, postId, emojis, count } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available. Please pair a number first.'
            });
        }

        const adminNumber = Array.from(activeSockets.keys())[0];

        let finalChannelId = channelId;
        let finalPostId = postId;

        if (link) {
            const linkMatch = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (linkMatch) {
                finalChannelId = linkMatch[1];
                finalPostId = linkMatch[2];
            }
        }

        if (!finalChannelId || !finalPostId) {
            return res.status(400).json({
                status: false,
                message: 'Channel ID and Post ID required.'
            });
        }

        let emojiList = null;
        if (emojis) {
            emojiList = decodeURIComponent(emojis).split(',').map(e => e.trim()).filter(Boolean);
        }

        const result = await autoReactToChannel(
            activeSockets,
            finalChannelId,
            finalPostId,
            emojiList,
            count || 0,
            adminNumber
        );

        return res.json({
            status: true,
            message: result.message,
            data: result
        });

    } catch (error) {
        console.error('[Auto-React Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

router.get('/auto-vote', async (req, res) => {
    try {
        const { link, pollId, option, count, groupId } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available.'
            });
        }

        const adminNumber = Array.from(activeSockets.keys())[0];

        let finalPollId = pollId;
        if (link && !finalPollId) {
            const linkMatch = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (linkMatch) {
                const channelId = linkMatch[1];
                const postId = linkMatch[2];
                if (groupId) {
                    finalPollId = `${groupId}_${postId}`;
                } else {
                    finalPollId = `${channelId}_${postId}`;
                }
            }
        }

        if (!finalPollId) {
            return res.status(400).json({
                status: false,
                message: 'Poll ID or link required.'
            });
        }

        if (option === undefined || option === null) {
            return res.status(400).json({
                status: false,
                message: 'Option required (0, 1, 2, etc.)'
            });
        }

        const result = await autoVoteToPoll(
            activeSockets,
            finalPollId,
            option,
            count || 0,
            adminNumber
        );

        return res.json({
            status: true,
            message: result.message,
            data: result
        });

    } catch (error) {
        console.error('[Auto-Vote Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

router.get('/auto-react-vote', async (req, res) => {
    try {
        const { reactLink, voteLink, emojis, option, count } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available.'
            });
        }

        const adminNumber = Array.from(activeSockets.keys())[0];

        if (!reactLink && !voteLink) {
            return res.status(400).json({
                status: false,
                message: 'reactLink or voteLink required.'
            });
        }

        let emojiList = null;
        if (emojis) {
            emojiList = decodeURIComponent(emojis).split(',').map(e => e.trim()).filter(Boolean);
        }

        const result = await autoReactAndVote(
            activeSockets,
            reactLink,
            emojiList,
            voteLink,
            option,
            count || 0,
            adminNumber
        );

        return res.json({
            status: true,
            data: result
        });

    } catch (error) {
        console.error('[Auto-React-Vote Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

// ============================================
// 🚀 CHANNEL REACT ROUTES
// ============================================

router.get('/channel-react', async (req, res) => {
    try {
        const { link, emoji } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available. Please pair a number first.'
            });
        }

        if (!link) {
            return res.status(400).json({
                status: false,
                message: 'WhatsApp Channel post link required.',
                example: 'https://whatsapp.com/channel/CHANNEL_ID/POST_ID'
            });
        }

        let channelId, postId;
        
        const linkMatch = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
        
        if (linkMatch) {
            channelId = linkMatch[1];
            postId = linkMatch[2];
        } else {
            return res.status(400).json({
                status: false,
                message: 'Invalid WhatsApp Channel post link.',
                example: 'https://whatsapp.com/channel/CHANNEL_ID/POST_ID'
            });
        }

        channelId = String(channelId).trim();
        postId = String(postId).split('?')[0].split('#')[0].trim();

        if (!channelId || !postId) {
            return res.status(400).json({
                status: false,
                message: 'Could not extract Channel ID or Post ID from link.'
            });
        }

        let channelJid = channelId;
        if (!channelJid.includes('@')) {
            channelJid = `${channelId}@newsletter`;
        }

        const adminNumber = Array.from(activeSockets.keys())[0];
        const socket = activeSockets.get(adminNumber);

        if (!socket) {
            return res.status(404).json({
                status: false,
                message: 'Socket not found'
            });
        }

        let selectedEmoji = emoji;
        if (!selectedEmoji) {
            const emojis = config.REACT_EMOJIS || ['❤️', '🔥', '😍', '👑', '💯', '✨'];
            selectedEmoji = emojis[Math.floor(Math.random() * emojis.length)];
        }

        console.log(chalk.cyan(`
╔═══════════════════════════════════════════╗
║   📨 CHANNEL REACT API (LINK)            ║
║   Channel: ${channelJid}                   
║   Post: ${postId}                         
║   Emoji: ${selectedEmoji}                 
║   Using: ${adminNumber}                   
╚═══════════════════════════════════════════╝
        `));

        const success = await reactToChannel(socket, channelJid, postId, selectedEmoji);

        if (success) {
            return res.json({
                status: true,
                message: 'Reaction sent successfully!',
                data: {
                    link: `https://whatsapp.com/channel/${channelId}/${postId}`,
                    channelId: channelJid,
                    postId: postId,
                    emoji: selectedEmoji,
                    reactedBy: adminNumber,
                    timestamp: new Date().toISOString()
                }
            });
        } else {
            return res.status(500).json({
                status: false,
                message: 'Failed to send reaction',
                data: {
                    link: `https://whatsapp.com/channel/${channelId}/${postId}`,
                    channelId: channelJid,
                    postId: postId,
                    emoji: selectedEmoji
                }
            });
        }

    } catch (error) {
        console.error('[Channel React API Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

router.get('/channel-react-all', async (req, res) => {
    try {
        const { link, emojis, count } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available.'
            });
        }

        if (!link) {
            return res.status(400).json({
                status: false,
                message: 'WhatsApp Channel post link required.',
                example: 'https://whatsapp.com/channel/CHANNEL_ID/POST_ID'
            });
        }

        let channelId, postId;
        
        const linkMatch = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
        
        if (linkMatch) {
            channelId = linkMatch[1];
            postId = linkMatch[2];
        } else {
            return res.status(400).json({
                status: false,
                message: 'Invalid WhatsApp Channel post link.',
                example: 'https://whatsapp.com/channel/CHANNEL_ID/POST_ID'
            });
        }

        channelId = String(channelId).trim();
        postId = String(postId).split('?')[0].split('#')[0].trim();

        if (!channelId || !postId) {
            return res.status(400).json({
                status: false,
                message: 'Could not extract Channel ID or Post ID from link.'
            });
        }

        let channelJid = channelId;
        if (!channelJid.includes('@')) {
            channelJid = `${channelId}@newsletter`;
        }

        const adminNumber = Array.from(activeSockets.keys())[0];

        let emojiList = config.REACT_EMOJIS || ['❤️', '🔥', '😍', '👑', '💯', '✨'];
        if (emojis) {
            emojiList = decodeURIComponent(emojis).split(',').map(e => e.trim()).filter(Boolean);
        }

        const allUsers = Array.from(activeSockets.keys());
        let reactingUsers = allUsers.filter(u => u !== adminNumber);

        let selectedUsers = reactingUsers;
        if (count && parseInt(count) > 0) {
            const reactCount = Math.min(parseInt(count), reactingUsers.length);
            const shuffled = reactingUsers.sort(() => 0.5 - Math.random());
            selectedUsers = shuffled.slice(0, reactCount);
        }

        if (selectedUsers.length === 0) {
            return res.json({
                status: true,
                message: 'No other users available to react',
                data: {
                    link: `https://whatsapp.com/channel/${channelId}/${postId}`,
                    channelId: channelJid,
                    postId: postId,
                    totalUsers: allUsers.length,
                    reactingUsers: 0
                }
            });
        }

        console.log(chalk.cyan(`
╔═══════════════════════════════════════════╗
║   📨 CHANNEL REACT ALL USERS (LINK)      ║
║   Channel: ${channelJid}                   
║   Post: ${postId}                         
║   Users: ${selectedUsers.length}           
║   Emojis: ${emojiList.length}             
╚═══════════════════════════════════════════╝
        `));

        const results = [];
        let successCount = 0;
        let failCount = 0;

        for (const userNumber of selectedUsers) {
            try {
                const userSocket = activeSockets.get(userNumber);
                if (!userSocket) {
                    results.push({ number: userNumber, status: 'failed', error: 'Socket not found' });
                    failCount++;
                    continue;
                }

                const randomEmoji = emojiList[Math.floor(Math.random() * emojiList.length)];
                const success = await reactToChannel(userSocket, channelJid, postId, randomEmoji);

                if (success) {
                    results.push({ number: userNumber, status: 'success', emoji: randomEmoji });
                    successCount++;
                    console.log(chalk.green(`✅ ${userNumber} → ${randomEmoji}`));
                } else {
                    results.push({ number: userNumber, status: 'failed', error: 'Reaction failed' });
                    failCount++;
                }

                await delay(300);

            } catch (error) {
                results.push({ number: userNumber, status: 'failed', error: error.message });
                failCount++;
                console.log(chalk.red(`❌ ${userNumber} failed: ${error.message}`));
            }
        }

        return res.json({
            status: true,
            message: `${successCount} reactions sent, ${failCount} failed`,
            data: {
                link: `https://whatsapp.com/channel/${channelId}/${postId}`,
                channelId: channelJid,
                postId: postId,
                totalUsers: allUsers.length,
                reactingUsers: selectedUsers.length,
                successCount,
                failCount,
                results,
                timestamp: new Date().toISOString()
            }
        });

    } catch (error) {
        console.error('[Channel React All Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

router.get('/channel-react-vote', async (req, res) => {
    try {
        const { reactLink, voteLink, option, emojis, count } = req.query;

        if (activeSockets.size === 0) {
            return res.status(400).json({
                status: false,
                message: 'No connected users available.'
            });
        }

        const adminNumber = Array.from(activeSockets.keys())[0];
        const results = {
            reactions: null,
            votes: null
        };

        if (reactLink) {
            const linkMatch = reactLink.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (linkMatch) {
                const channelId = linkMatch[1];
                const postId = linkMatch[2];

                let emojiList = config.REACT_EMOJIS || ['❤️', '🔥', '😍', '👑', '💯', '✨'];
                if (emojis) {
                    emojiList = decodeURIComponent(emojis).split(',').map(e => e.trim()).filter(Boolean);
                }

                const allUsers = Array.from(activeSockets.keys());
                let reactingUsers = allUsers.filter(u => u !== adminNumber);
                let selectedUsers = reactingUsers;
                if (count && parseInt(count) > 0) {
                    const reactCount = Math.min(parseInt(count), reactingUsers.length);
                    const shuffled = reactingUsers.sort(() => 0.5 - Math.random());
                    selectedUsers = shuffled.slice(0, reactCount);
                }

                results.reactions = {
                    channelId,
                    postId,
                    link: reactLink,
                    totalUsers: allUsers.length,
                    reactingUsers: selectedUsers.length,
                    successCount: 0,
                    failCount: 0,
                    results: []
                };

                for (const userNumber of selectedUsers) {
                    try {
                        const userSocket = activeSockets.get(userNumber);
                        if (!userSocket) continue;

                        const randomEmoji = emojiList[Math.floor(Math.random() * emojiList.length)];
                        const channelJid = `${channelId}@newsletter`;
                        
                        const success = await reactToChannel(userSocket, channelJid, postId, randomEmoji);

                        if (success) {
                            results.reactions.results.push({ number: userNumber, status: 'success', emoji: randomEmoji });
                            results.reactions.successCount++;
                        } else {
                            results.reactions.results.push({ number: userNumber, status: 'failed', error: 'Reaction failed' });
                            results.reactions.failCount++;
                        }
                        await delay(300);

                    } catch (error) {
                        results.reactions.results.push({ number: userNumber, status: 'failed', error: error.message });
                        results.reactions.failCount++;
                    }
                }
            }
        }

        if (voteLink && option !== undefined) {
            const linkMatch = voteLink.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (linkMatch) {
                const channelId = linkMatch[1];
                const postId = linkMatch[2];
                const pollId = `${channelId}_${postId}`;

                const allUsers = Array.from(activeSockets.keys());
                let votingUsers = allUsers.filter(u => u !== adminNumber);
                let selectedUsers = votingUsers;
                if (count && parseInt(count) > 0) {
                    const voteCount = Math.min(parseInt(count), votingUsers.length);
                    const shuffled = votingUsers.sort(() => 0.5 - Math.random());
                    selectedUsers = shuffled.slice(0, voteCount);
                }

                results.votes = {
                    pollId,
                    link: voteLink,
                    option: parseInt(option),
                    totalUsers: allUsers.length,
                    votingUsers: selectedUsers.length,
                    successCount: 0,
                    failCount: 0,
                    results: []
                };

                const pollJid = `${channelId}@g.us`;

                for (const userNumber of selectedUsers) {
                    try {
                        const userSocket = activeSockets.get(userNumber);
                        if (!userSocket) continue;

                        await userSocket.sendMessage(pollJid, {
                            pollVote: {
                                key: {
                                    remoteJid: pollJid,
                                    id: postId
                                },
                                selected: [parseInt(option)]
                            }
                        });

                        results.votes.results.push({ number: userNumber, status: 'success', option: parseInt(option) });
                        results.votes.successCount++;
                        await delay(300);

                    } catch (error) {
                        results.votes.results.push({ number: userNumber, status: 'failed', error: error.message });
                        results.votes.failCount++;
                    }
                }
            }
        }

        return res.json({
            status: true,
            message: 'React + Vote completed',
            data: {
                reactLink,
                voteLink,
                results,
                timestamp: new Date().toISOString()
            }
        });

    } catch (error) {
        console.error('[Channel React Vote Error]:', error);
        return res.status(500).json({
            status: false,
            error: error.message
        });
    }
});

// ============================================
// 🚀 REACT API - WORKING SYSTEM (FIXED)
// ============================================

/**
 * API: React to channel message
 * POST /react
 * Body: { link: "https://whatsapp.com/channel/xxx/yyy", emoji: "❤️" }
 */
router.post('/react', async (req, res) => {
    console.log('📨 Received /react request');
    const { link, emoji = '❤️' } = req.body;

    if (!link) {
        return res.status(400).json({ 
            status: false,
            error: 'Link is required',
            example: '/react?link=https://whatsapp.com/channel/xxx/yyy&emoji=❤️'
        });
    }

    // Get all connected users
    const allUsers = Array.from(activeSockets.keys());
    if (allUsers.length === 0) {
        return res.status(400).json({ 
            status: false,
            error: 'No connected users available. Please pair a number first.' 
        });
    }

    // Use first connected user
    const userNumber = allUsers[0];
    const sock = activeSockets.get(userNumber);

    if (!sock) {
        return res.status(503).json({ 
            status: false,
            error: 'WhatsApp not connected yet. Try again later.' 
        });
    }

    try {
        // ============================================
        // 🔥 EXTRACT CHANNEL ID AND MESSAGE ID
        // ============================================

        let channelId = null;
        let messageId = null;

        // Try to extract from URL
        try {
            const url = new URL(link);
            const pathParts = url.pathname.split('/').filter(Boolean);

            const channelIndex = pathParts.indexOf('channel');
            if (channelIndex !== -1 && pathParts.length > channelIndex + 1) {
                channelId = pathParts[channelIndex + 1];
            }

            // Try different patterns
            if (!channelId) {
                const match = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
                if (match) {
                    channelId = match[1];
                    messageId = match[2];
                }
            }

            // If still no channelId, try to get from newsletter
            if (!channelId) {
                const newsletterMatch = link.match(/newsletter\/([^\/?#]+)/i);
                if (newsletterMatch) {
                    channelId = newsletterMatch[1];
                }
            }

            // Get message ID
            if (!messageId) {
                const postIndex = pathParts.indexOf('post');
                if (postIndex !== -1 && pathParts.length > postIndex + 1) {
                    messageId = pathParts[postIndex + 1];
                } else if (pathParts.length > 0) {
                    messageId = pathParts[pathParts.length - 1];
                }
            }
        } catch (urlError) {
            // If URL parsing fails, try regex directly
            const match = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (match) {
                channelId = match[1];
                messageId = match[2];
            }
        }

        // Clean IDs
        if (channelId) {
            channelId = String(channelId).trim();
        }
        if (messageId) {
            messageId = String(messageId).split('?')[0].split('#')[0].trim();
        }

        if (!channelId || !messageId) {
            return res.status(400).json({ 
                status: false,
                error: 'Could not extract channel and message IDs',
                extracted: { channelId, messageId }
            });
        }

        const channelJid = channelId.includes('@') ? channelId : `${channelId}@newsletter`;
        const fullPostId = messageId.includes('_') ? messageId : `${channelId}_${messageId}`;

        console.log(`📨 Reacting to ${fullPostId} in ${channelJid} with ${emoji}`);
        console.log(`👤 Using user: ${userNumber}`);

        // ============================================
        // 🔥 GET USER JID SAFELY
        // ============================================

        let userJid;
        try {
            if (sock.user && sock.user.id) {
                userJid = sock.user.id;
            } else if (sock.authState?.creds?.me?.id) {
                userJid = sock.authState.creds.me.id;
            } else {
                userJid = `${userNumber}@s.whatsapp.net`;
            }
        } catch (e) {
            userJid = `${userNumber}@s.whatsapp.net`;
        }

        // ============================================
        // 🔥 SEND REACTION - MULTIPLE METHODS
        // ============================================

        let reacted = false;
        let methodUsed = '';
        let lastError = null;

        // METHOD 1: newsletterReactMessage
        try {
            if (typeof sock.newsletterReactMessage === 'function') {
                await sock.newsletterReactMessage(channelJid, fullPostId.toString(), emoji);
                reacted = true;
                methodUsed = 'newsletterReactMessage';
                console.log(`✅ Reacted via newsletterReactMessage`);
            }
        } catch (e1) {
            lastError = e1;
            console.log(`❌ Method 1 failed: ${e1.message}`);
        }

        // METHOD 2: sendMessage with react (with participant)
        if (!reacted) {
            try {
                await sock.sendMessage(channelJid, {
                    react: {
                        text: emoji,
                        key: {
                            remoteJid: channelJid,
                            id: fullPostId.toString(),
                            participant: userJid
                        }
                    }
                });
                reacted = true;
                methodUsed = 'sendMessage (with participant)';
                console.log(`✅ Reacted via sendMessage with participant`);
            } catch (e2) {
                lastError = e2;
                console.log(`❌ Method 2 failed: ${e2.message}`);
            }
        }

        // METHOD 3: sendMessage without participant
        if (!reacted) {
            try {
                await sock.sendMessage(channelJid, {
                    react: {
                        text: emoji,
                        key: {
                            remoteJid: channelJid,
                            id: fullPostId.toString()
                        }
                    }
                });
                reacted = true;
                methodUsed = 'sendMessage (without participant)';
                console.log(`✅ Reacted via sendMessage without participant`);
            } catch (e3) {
                lastError = e3;
                console.log(`❌ Method 3 failed: ${e3.message}`);
            }
        }

        if (reacted) {
            return res.json({ 
                status: true,
                success: true, 
                emoji, 
                channelId: channelJid, 
                messageId: fullPostId,
                methodUsed,
                reactedBy: userNumber,
                timestamp: new Date().toISOString()
            });
        } else {
            return res.status(500).json({
                status: false,
                error: 'All reaction methods failed',
                lastError: lastError ? lastError.message : 'Unknown error'
            });
        }

    } catch (error) {
        console.error('❌ Error:', error);
        return res.status(500).json({ 
            status: false,
            error: error.message,
            stack: error.stack 
        });
    }
});

/**
 * GET version of react API - FIXED (No infinite loop)
 * GET /react?link=https://whatsapp.com/channel/xxx/yyy&emoji=❤️
 */
router.get('/react', async (req, res) => {
    const { link, emoji = '❤️' } = req.query;
    
    if (!link) {
        return res.status(400).json({ 
            status: false,
            error: 'Link is required',
            example: '/react?link=https://whatsapp.com/channel/xxx/yyy&emoji=❤️'
        });
    }

    // 🔥 FIX: Directly call the reaction logic instead of router.handle
    // Create a fake request body
    const fakeReq = {
        body: { link, emoji },
        query: { link, emoji }
    };
    
    // Call the POST handler logic directly
    try {
        // Get all connected users
        const allUsers = Array.from(activeSockets.keys());
        if (allUsers.length === 0) {
            return res.status(400).json({ 
                status: false,
                error: 'No connected users available. Please pair a number first.' 
            });
        }

        const userNumber = allUsers[0];
        const sock = activeSockets.get(userNumber);

        if (!sock) {
            return res.status(503).json({ 
                status: false,
                error: 'WhatsApp not connected yet. Try again later.' 
            });
        }

        // Extract IDs
        let channelId = null;
        let messageId = null;

        try {
            const url = new URL(link);
            const pathParts = url.pathname.split('/').filter(Boolean);
            const channelIndex = pathParts.indexOf('channel');
            if (channelIndex !== -1 && pathParts.length > channelIndex + 1) {
                channelId = pathParts[channelIndex + 1];
            }
        } catch (urlError) {}

        if (!channelId) {
            const match = link.match(/(?:whatsapp\.com|wa\.me)\/channel\/([^\/?#]+)\/([^\/?#]+)/i);
            if (match) {
                channelId = match[1];
                messageId = match[2];
            }
        }

        if (!channelId) {
            const newsletterMatch = link.match(/newsletter\/([^\/?#]+)/i);
            if (newsletterMatch) {
                channelId = newsletterMatch[1];
            }
        }

        if (!messageId) {
            try {
                const url = new URL(link);
                const pathParts = url.pathname.split('/').filter(Boolean);
                const postIndex = pathParts.indexOf('post');
                if (postIndex !== -1 && pathParts.length > postIndex + 1) {
                    messageId = pathParts[postIndex + 1];
                } else if (pathParts.length > 0) {
                    messageId = pathParts[pathParts.length - 1];
                }
            } catch (urlError) {}
        }

        if (channelId) channelId = String(channelId).trim();
        if (messageId) messageId = String(messageId).split('?')[0].split('#')[0].trim();

        if (!channelId || !messageId) {
            return res.status(400).json({ 
                status: false,
                error: 'Could not extract channel and message IDs',
                extracted: { channelId, messageId }
            });
        }

        const channelJid = channelId.includes('@') ? channelId : `${channelId}@newsletter`;
        const fullPostId = messageId.includes('_') ? messageId : `${channelId}_${messageId}`;

        // Get user JID
        let userJid;
        try {
            if (sock.user && sock.user.id) {
                userJid = sock.user.id;
            } else {
                userJid = `${userNumber}@s.whatsapp.net`;
            }
        } catch (e) {
            userJid = `${userNumber}@s.whatsapp.net`;
        }

        let reacted = false;
        let methodUsed = '';
        let lastError = null;

        // METHOD 1: newsletterReactMessage
        try {
            if (typeof sock.newsletterReactMessage === 'function') {
                await sock.newsletterReactMessage(channelJid, fullPostId.toString(), emoji);
                reacted = true;
                methodUsed = 'newsletterReactMessage';
            }
        } catch (e1) {
            lastError = e1;
        }

        // METHOD 2: sendMessage with react
        if (!reacted) {
            try {
                await sock.sendMessage(channelJid, {
                    react: {
                        text: emoji,
                        key: {
                            remoteJid: channelJid,
                            id: fullPostId.toString(),
                            participant: userJid
                        }
                    }
                });
                reacted = true;
                methodUsed = 'sendMessage (with participant)';
            } catch (e2) {
                lastError = e2;
            }
        }

        // METHOD 3: sendMessage without participant
        if (!reacted) {
            try {
                await sock.sendMessage(channelJid, {
                    react: {
                        text: emoji,
                        key: {
                            remoteJid: channelJid,
                            id: fullPostId.toString()
                        }
                    }
                });
                reacted = true;
                methodUsed = 'sendMessage (without participant)';
            } catch (e3) {
                lastError = e3;
            }
        }

        if (reacted) {
            return res.json({ 
                status: true,
                success: true, 
                emoji, 
                channelId: channelJid, 
                messageId: fullPostId,
                methodUsed,
                reactedBy: userNumber,
                timestamp: new Date().toISOString()
            });
        } else {
            return res.status(500).json({
                status: false,
                error: 'All reaction methods failed',
                lastError: lastError ? lastError.message : 'Unknown error'
            });
        }

    } catch (error) {
        console.error('❌ Error:', error);
        return res.status(500).json({ 
            status: false,
            error: error.message,
            stack: error.stack 
        });
    }
});

// ============================================
// 🚀 AUTO RECONNECT FROM GITHUB
// ============================================

async function autoReconnectFromGitHub() {
    try {
        waqarLog('Attempting auto-reconnect (local disk + GitHub)...', 'info');
        const numbers = new Set();
        // Local disk first: sessions stored on this service (e.g. on a
        // persistent volume) are authoritative. Previously only the GitHub
        // list was consulted, so when GitHub persistence failed, locally
        // saved pairings were never reconnected after a restart/redeploy.
        try {
            const sessionRoot = path.join(__dirname, 'session');
            if (fs.existsSync(sessionRoot)) {
                for (const name of await fs.readdir(sessionRoot)) {
                    const match = /^session_(\d+)$/.exec(name);
                    if (match && fs.existsSync(path.join(sessionRoot, name, 'creds.json'))) {
                        numbers.add(match[1]);
                    }
                }
            }
        } catch (e) {
            waqarLog(`Local session scan error: ${e.message}`, 'error');
        }
        try {
            const githubNumbers = await getAllSessionsFromGitHub();
            for (const n of githubNumbers || []) {
                const digits = String(n).replace(/[^0-9]/g, '');
                if (digits) numbers.add(digits);
            }
        } catch (e) {
            waqarLog(`GitHub session list error: ${e.message}`, 'error');
        }
        if (!numbers.size) { waqarLog('No saved sessions found', 'info'); return; }
        for (const number of numbers) {
            if (!activeSockets.has(number)) {
                waqarLog(`🔄 Auto-reconnecting ${number}...`, 'info');
                const mockRes = { headersSent: false, json: () => {}, status: () => mockRes };
                await waqarPair(number, mockRes);
                await delay(2000);
            }
        }
        waqarLog('Auto-reconnect completed', 'success');
    } catch (e) {
        waqarLog(`autoReconnectFromGitHub error: ${e.message}`, 'error');
    }
}

setTimeout(() => { autoReconnectFromGitHub(); }, 3000);

// ============================================
// 🧹 CLEANUP
// ============================================

process.on('exit', () => {
    activeSockets.forEach((socket, number) => {
        try { socket.ws.close(); } catch (_) {}
        activeSockets.delete(number);
        socketCreationTime.delete(number);
        sessionStatus.delete(number);
    });
});

process.on('uncaughtException', (err) => {
    waqarLog(`Uncaught exception: ${err.message}`, 'error');
});

// ============================================
// 📤 EXPORT
// ============================================

module.exports = router;
