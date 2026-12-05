const config = require('../settings');

async function resolveChannelJid(conn) {
    const jids = new Set((config.CHANNEL_IDS || []).filter(Boolean));
    if (config.CHANNEL_JID) jids.add(config.CHANNEL_JID);
    const m = String(config.CHANNEL_LINK || '').match(/channel\/([A-Za-z0-9_-]+)/);
    if (m) {
        try {
            const meta = await conn.newsletterMetadata('invite', m[1]);
            if (meta && meta.id) jids.add(meta.id);
        } catch (e) { console.log('[Channel] resolve error:', e.message); }
    }
    return [...jids];
}

// Auto channel follow system REMOVED on 2026-12-05 at the owner's order.
// The bot never follows channels automatically; followChannels() is gone.

module.exports = { resolveChannelJid };
