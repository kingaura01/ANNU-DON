// ============================================
// ⚡ VIEW ONCE PLUGIN - ANNU-DON (FINAL)
// 👑 Developer: ANNU-DON
// 🔥 Fixed: Unsupported media type error + Download fix
// ============================================

const {
  downloadContentFromMessage,
  downloadMediaMessage
} = require('@whiskeysockets/baileys');
const { fakevCard } = require('../lib/fakevCard');
const { waqar } = require('../waqar');
const config = require('../settings');
const {
  DEFAULT_KEYWORDS,
  loadKeywords,
  addKeyword,
  removeKeyword
} = require('../lib/vv-keywords');
const { unwrapQuotedEnvelope } = require('../lib/vv-message');

// ============================================
// ⚡ GIRL THEME KEYWORDS
// ============================================
const positiveKeywords = loadKeywords(DEFAULT_KEYWORDS);

// ============================================
// 🔥 VIEW ONCE HANDLER (FULLY FIXED)
// ============================================

async function handleViewOnce(client, mek, m, context) {
    try {
        const { from, reply, quoted, isReply, repliedType, sender } = context;

        let viewOnceContent = null;
        let isViewOnce = false;
        let buffer = null;
        let mtype = null;
        let originalCaption = '';
        let mimetype = '';
        let ptt = false;

        // ── Get quoted message ──
        const quotedMsg = unwrapQuotedEnvelope(
            quoted ||
            mek?.quoted ||
            mek?.message?.extendedTextMessage?.contextInfo?.quotedMessage
        );

        if (!quotedMsg) {
            return reply(`⚡ Please reply to a *view once* image/video/audio message.\n\n*Use:* .vv [reply]`);
        }

        // ── Check if view once ──
        if (quotedMsg.viewOnceMessageV2Extension) {
            isViewOnce = true;
            viewOnceContent = quotedMsg.viewOnceMessageV2Extension.message;
        } else if (quotedMsg.viewOnceMessageV2) {
            isViewOnce = true;
            viewOnceContent = quotedMsg.viewOnceMessageV2.message;
        } else if (quotedMsg.viewOnceMessage) {
            isViewOnce = true;
            viewOnceContent = quotedMsg.viewOnceMessage.message;
        } else if (quotedMsg.imageMessage?.viewOnce) {
            isViewOnce = true;
            viewOnceContent = { imageMessage: quotedMsg.imageMessage };
        } else if (quotedMsg.videoMessage?.viewOnce) {
            isViewOnce = true;
            viewOnceContent = { videoMessage: quotedMsg.videoMessage };
        } else if (quotedMsg.audioMessage?.viewOnce) {
            isViewOnce = true;
            viewOnceContent = { audioMessage: quotedMsg.audioMessage };
        }

        if (!isViewOnce || !viewOnceContent) {
            return reply(`⚡ Please reply to a *view once* image/video/audio message! 💜`);
        }

        // ── Detect mtype + mimetype ──
        if (viewOnceContent.imageMessage) {
            originalCaption = viewOnceContent.imageMessage.caption || '';
            mimetype = viewOnceContent.imageMessage.mimetype || 'image/jpeg';
            mtype = 'image';
        } else if (viewOnceContent.videoMessage) {
            originalCaption = viewOnceContent.videoMessage.caption || '';
            mimetype = viewOnceContent.videoMessage.mimetype || 'video/mp4';
            mtype = 'video';
        } else if (viewOnceContent.audioMessage) {
            mimetype = viewOnceContent.audioMessage.mimetype || 'audio/mpeg';
            ptt = viewOnceContent.audioMessage.ptt || false;
            mtype = 'audio';
        } else if (viewOnceContent.mimetype) {
            if (viewOnceContent.mimetype.startsWith('image')) mtype = 'image';
            else if (viewOnceContent.mimetype.startsWith('video')) mtype = 'video';
            else if (viewOnceContent.mimetype.startsWith('audio')) mtype = 'audio';
            mimetype = viewOnceContent.mimetype;
        }

        if (!mtype) {
            return reply(`⚡ Unsupported media type! Please reply to image/video/audio view once. 💜`);
        }

        // ── Download with correct baileys mtype ──
        try {
            let msgToDownload = viewOnceContent;
            // Baileys v7 (rc14) downloadContentFromMessage expects the SHORT
            // media type ('image' | 'video' | 'audio' | 'ptt'). Passing
            // 'imageMessage' etc. makes the HKDF key info "WhatsApp undefined
            // Keys", so decryption fails and every download errors out.
            let baileysMtype = mtype;

            if (viewOnceContent.imageMessage) {
                msgToDownload = viewOnceContent.imageMessage;
                baileysMtype = 'image';
            } else if (viewOnceContent.videoMessage) {
                msgToDownload = viewOnceContent.videoMessage;
                baileysMtype = 'video';
            } else if (viewOnceContent.audioMessage) {
                msgToDownload = viewOnceContent.audioMessage;
                baileysMtype = viewOnceContent.audioMessage.ptt ? 'ptt' : 'audio';
            } else {
                const keyMap = { image: 'image', video: 'video', audio: 'audio' };
                baileysMtype = keyMap[mtype] || mtype;
            }

            const stream = await downloadContentFromMessage(msgToDownload, baileysMtype);
            const chunks = [];
            for await (const chunk of stream) {
                chunks.push(chunk);
            }
            buffer = Buffer.concat(chunks);

        } catch (e) {
            console.error('[ViewOnce] Primary download error:', e.message);

            // ── Fallback ──
            try {
                // Official Baileys can re-request expired media URLs when it
                // receives the complete WAMessage envelope. This is required
                // for many view-once messages and cannot be done with only the
                // nested image/video/audio payload.
                const envelope = {
                    key: quoted?.key || mek?.key,
                    message: quotedMsg
                };
                const logger = client.logger || {
                    info() {},
                    warn() {},
                    error() {},
                    debug() {}
                };
                buffer = await downloadMediaMessage(envelope, 'buffer', {}, {
                    logger,
                    reuploadRequest: async (message) => {
                        if (typeof client.updateMediaMessage === 'function') {
                            return (await client.updateMediaMessage(message)) || message;
                        }
                        return message;
                    }
                });

                if (!buffer?.length && typeof quoted?.download === 'function') {
                    buffer = await quoted.download();
                }
            } catch (e2) {
                console.error('[ViewOnce] Re-upload download error:', e2.message);
                try {
                    if (typeof quoted?.download === 'function') {
                        buffer = await quoted.download();
                    } else if (typeof mek?.quoted?.download === 'function') {
                        buffer = await mek.quoted.download();
                    }
                } catch (e3) {
                    console.error('[ViewOnce] Final download error:', e3.message);
                }
            }
        }

        if (!buffer || buffer.length === 0) {
            return reply('❌ Failed to download media. Please try again.');
        }

        // ── Reaction: processing ──
        await client.sendMessage(from, { react: { text: '⚡', key: mek.key } });

        const DESCRIPTION = config.DESCRIPTION || "⚡ 𝗣𝗼𝘄𝗲𝗿𝗲𝗱 𝗯𝘆 ANNU-DON ⚡";

        let captionText = `⚡ *View Once Retrieved*\n\n`;
        if (originalCaption) captionText += `📝 *Caption:* ${originalCaption}\n`;
        captionText += `📁 *Type:* ${mtype.charAt(0).toUpperCase() + mtype.slice(1)}\n`;
        captionText += `📦 *Size:* ${formatBytes(buffer.length)}\n\n`;
        captionText += `> *© ${DESCRIPTION}*`;

        const contextInfo = {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
                newsletterName: '⚡ ANNU-DON ⚡',
                serverMessageId: 143
            }
        };

        let messageContent = {};
        if (mtype === 'image') {
            messageContent = { image: buffer, caption: captionText, mimetype, contextInfo };
        } else if (mtype === 'video') {
            messageContent = { video: buffer, caption: captionText, mimetype, contextInfo };
        } else if (mtype === 'audio') {
            messageContent = { audio: buffer, mimetype, ptt };
        } else {
            return reply(`⚡ Unsupported media type: ${mtype} 💜`);
        }

        // ── Send to DM ──
        await client.sendMessage(sender, messageContent, { quoted: fakevCard });
        await client.sendMessage(from, { react: { text: '💜', key: mek.key } });

    } catch (error) {
        console.error('[ViewOnce] Error:', error);
        await context.reply(`❌ Error: ${error.message || error}`);
        await client.sendMessage(context.from, { react: { text: '❌', key: mek.key } });
    }
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// ============================================
// ⚡ AUTO VIEW ONCE (Without Prefix)
// ============================================
waqar({
  'on': "body"
}, async (client, mek, m, {
  from,
  body,
  isOwner,
  isCreator,
  reply,
  sender,
  isReply,
  quoted,
  quotedMessage,
  repliedType
}) => {
  try {
    if (!isOwner && !isCreator) return;

    const messageText = body?.trim()?.toLowerCase() || '';
    const hasExactKeywordOnly = positiveKeywords.some(keyword =>
      messageText === keyword.toLowerCase()
    );

    if (!hasExactKeywordOnly) return;

    await handleViewOnce(client, mek, m, {
        from, reply, quoted, isReply, repliedType, sender
    });

  } catch (error) {
    console.error("⚡ View Once Auto Error:", error);
  }
});

// ============================================
// 👑 VV COMMAND
// ============================================
waqar({
  pattern: "vv",
  alias: ["vv3", "viewonce", "getvv", "savemedia"],
  react: "👑",
  desc: "⚡ Retrieve view once messages (Owner Only)",
  category: "owner",
  filename: __filename
}, async (client, mek, m, {
  from,
  isOwner,
  isCreator,
  reply,
  sender,
  isReply,
  quoted,
  quotedMessage,
  repliedType
}) => {
  try {
    if (!isOwner && !isCreator) {
      return reply(`⚡ Only ANNU-DON (Owner) can use this! 👑💜`);
    }

    if (!isReply) {
      const helpMsg = `
╭═══✿══════════════╗
│  ✿ 𝗩𝗜𝗘𝗪 𝗢𝗡𝗖𝗘 𝗛𝗘𝗟𝗣 ✿
│  ✿━━━━━━━━━━━━━━━✿
│  ✿ 👑 Reply to a view once
│  ✿ 📸 Image, Video, Audio
│  ✿ 💜 Auto-save to DM
╰═══✿══════════════╝

⚡ Example:
.vv (reply to view once)
⚡ Ya kisi view-once photo/video par *koi bhi reaction* laga dein — bot khud save karke DM kar dega

⚡ 𝗣𝗼𝘄𝗲𝗿𝗲𝗱 𝗯𝘆 ANNU-DON ⚡
      `;
      return reply(helpMsg);
    }

    await handleViewOnce(client, mek, m, {
        from, reply, quoted, isReply, repliedType, sender
    });

  } catch (error) {
    console.error("⚡ VV Error:", error);
    reply(`⚡ Error: ${error.message} 💜`);
  }
});

// ============================================
// ⚡ VV2 - SEND TO DM
// ============================================
waqar({
  pattern: "vv2",
  alias: ["sendvv", "dmvv", "saveto"],
  react: "💜",
  desc: "⚡ Send view once to DM (Owner Only)",
  category: "owner",
  filename: __filename
}, async (client, mek, m, {
  from,
  isOwner,
  isCreator,
  reply,
  sender,
  isReply,
  quoted,
  quotedMessage,
  repliedType
}) => {
  try {
    if (!isOwner && !isCreator) {
      return reply(`⚡ Only ANNU-DON (Owner) can use this! 👑💜`);
    }

    if (!isReply) {
      return reply(`⚡ Reply to a view once message to send to DM! 💜`);
    }

    await handleViewOnce(client, mek, m, {
        from, reply, quoted, isReply, repliedType, sender
    });

  } catch (error) {
    console.error("⚡ VV2 Error:", error);
    reply(`⚡ Error: ${error.message} 💜`);
  }
});

// ============================================
// 👑 VV KEYWORDS LIST
// ============================================
waqar({
  pattern: "vvkeywords",
  alias: ["vvlist", "viewkeywords"],
  react: "📋",
  desc: "⚡ Show view once keywords (Owner Only)",
  category: "owner",
  filename: __filename
}, async (client, mek, m, {
  from,
  isOwner,
  isCreator,
  reply
}) => {
  try {
    if (!isOwner && !isCreator) {
      return reply(`⚡ Only ANNU-DON (Owner) can use this! 👑💜`);
    }

    const keywordsList = positiveKeywords.join(', ');

    const msg = `
╭═══✿══════════════╗
│  ✿ 𝗩𝗜𝗘𝗪 𝗢𝗡𝗖𝗘 𝗞𝗘𝗬𝗪𝗢𝗥𝗗𝗦 ✿
│  ✿━━━━━━━━━━━━━━━✿
│  ✿ 📋 Total: ${positiveKeywords.length} keywords
│  ✿ ━━━━━━━━━━━━━━━✿
│  ✿ ${keywordsList}
╰═══✿══════════════╝

⚡ 𝗣𝗼𝘄𝗲𝗿𝗲𝗱 𝗯𝘆 ANNU-DON ⚡

📌 Usage:
• Reply to view once with keyword
• .vv (reply to view once)
• .vv2 (send to DM)
      `;

    reply(msg);

  } catch (error) {
    console.error("⚡ VV Keywords Error:", error);
    reply(`⚡ Error: ${error.message} 💜`);
  }
});

// ============================================
// ⚡ ADD KEYWORD
// ============================================
waqar({
  pattern: "addkeyword",
  alias: ["addvv", "newkeyword"],
  react: "➕",
  desc: "⚡ Add new view once keyword (Owner Only)",
  category: "owner",
  filename: __filename
}, async (client, mek, m, {
  from,
  isOwner,
  isCreator,
  reply,
  text
}) => {
  try {
    if (!isOwner && !isCreator) {
      return reply(`⚡ Only ANNU-DON (Owner) can use this! 👑💜`);
    }

    if (!text) {
      return reply(`⚡ Please provide a keyword to add!\nExample: .addkeyword beautiful 💜`);
    }

    const result = addKeyword(positiveKeywords, text);
    if (!result.added) {
      if (result.reason === 'exists') {
        return reply(`⚡ Keyword "${result.keyword}" already exists! 💜`);
      }
      return reply(`⚡ Please provide a keyword to add! 💜`);
    }

    reply(`✅ "${result.keyword}" added and saved! Total: ${positiveKeywords.length} keywords`);

  } catch (error) {
    console.error("⚡ Add Keyword Error:", error);
    reply(`⚡ Error: ${error.message} 💜`);
  }
});

// ============================================
// ⚡ REMOVE KEYWORD
// ============================================
waqar({
  pattern: "removekeyword",
  alias: ["removevv", "delvv", "deletekeyword"],
  react: "➖",
  desc: "⚡ Remove view once keyword (Owner Only)",
  category: "owner",
  filename: __filename
}, async (client, mek, m, {
  from,
  isOwner,
  isCreator,
  reply,
  text
}) => {
  try {
    if (!isOwner && !isCreator) {
      return reply(`⚡ Only ANNU-DON (Owner) can use this! 👑💜`);
    }

    if (!text) {
      return reply(`⚡ Please provide a keyword to remove!\nExample: .removekeyword beautiful 💜`);
    }

    const result = removeKeyword(positiveKeywords, text);
    if (!result.removed) {
      return reply(`⚡ Keyword "${result.keyword}" not found! 💜`);
    }

    reply(`❌ "${result.keyword}" removed and saved! Total: ${positiveKeywords.length} keywords`);

  } catch (error) {
    console.error("⚡ Remove Keyword Error:", error);
    reply(`⚡ Error: ${error.message} 💜`);
  }
});

// ============================================
// ⚡ REACTION TRIGGER
// main.js mein _vvStore populate karna zaroori hai
// ============================================
global.__gojoVVReaction = async (client, reactionMek) => {
    try {
        const reaction = reactionMek?.message?.reactionMessage;
        if (!reaction || !reaction.text) return;

        const targetId = reaction.key?.id;
        if (!targetId) return;

        const entry = global._vvStore?.get(targetId);
        if (!entry || !entry.mek) return;

        const targetMek = entry.mek;
        const chatJid = reactionMek.key.remoteJid;
        const ownerJid = (client.user?.id || '').split(':')[0].split('@')[0] + '@s.whatsapp.net';

        await handleViewOnce(client, targetMek, null, {
            from: chatJid,
            reply: (text) => client.sendMessage(chatJid, { text }),
            quoted: targetMek,   // fixed: was targetMek.message
            isReply: true,
            repliedType: undefined,
            sender: ownerJid
        });
    } catch (error) {
        console.error('[VV-Reaction] Error:', error.message);
    }
};

// ── main.js mein yeh block add karo (incoming message handler ke andar) ──
// if (!global._vvStore) global._vvStore = new Map();
// const _msgId = mek?.key?.id;
// const _isVO = mek?.message?.viewOnceMessageV2 || mek?.message?.viewOnceMessageV2Extension;
// if (_msgId && _isVO) {
//     global._vvStore.set(_msgId, { mek, ts: Date.now() });
//     for (const [k, v] of global._vvStore) {
//         if (Date.now() - v.ts > 1800000) global._vvStore.delete(k);
//     }
// }

console.log('⚡ ANNU-DON - View Once plugin loaded! 💜');
