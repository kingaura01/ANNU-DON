'use strict';

// 🎨 ANNU-DON — AI Image Generator (.img)
// Format: .img prompt text
// Example: .img a red sports car in a neon city at night
// Key: Railway Variables mein GEMINI_API_KEY (process.env se parhta hai).

const { waqar } = require('../waqar');

const GEN_TIMEOUT_MS = 90000;
// Har model ki quota alag hoti hai — pehla 429/404 de to doosra try hota hai.
const MODELS = ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'];

async function generateImage(prompt) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY set nahi hai — Railway Variables mein add karein');

    let lastError = null;
    for (const model of MODELS) {
        try {
            return await generateWithModel(prompt, key, model);
        } catch (error) {
            lastError = error;
            const msg = (error && error.message) || '';
            // Sirf quota (429) ya model-na-milne (404) par agla model try karein.
            if (!/\(429\)|\(404\)/.test(msg)) throw error;
            console.error(`[AI-IMG] ${model} failed (${msg.slice(0, 80)}), trying next model...`);
        }
    }
    throw lastError || new Error('Gemini ne image nahi bheji');
}

async function generateWithModel(prompt, key, model) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEN_TIMEOUT_MS);
    try {
        const res = await fetch(url, {
            method: 'POST',
            signal: controller.signal,
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': key,
                'User-Agent': 'ANNU-DON-Bot'
            },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }]
            })
        });
        if (!res.ok) {
            let detail = '';
            try {
                const errJson = await res.json();
                detail = (errJson && errJson.error && errJson.error.message) || '';
            } catch (e) { /* ignore */ }
            throw new Error(`Gemini error (${res.status})${detail ? ': ' + String(detail).slice(0, 200) : ''}`);
        }
        const data = await res.json();
        const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        for (const part of parts) {
            const inline = part.inlineData || part.inline_data;
            if (inline && inline.data) {
                const buffer = Buffer.from(inline.data, 'base64');
                if (buffer.length) return buffer;
            }
        }
        const textPart = parts.find(p => p.text);
        if (textPart) throw new Error('Gemini ne image nahi bheji: ' + String(textPart.text).slice(0, 150));
        throw new Error('Gemini ne image nahi bheji (empty response)');
    } finally {
        clearTimeout(timer);
    }
}

waqar({
    pattern: 'img',
    alias: ['aiimg', 'draw', 'tasveer'],
    desc: '🎨 Prompt se AI image banayein — Format: .img prompt text',
    category: 'ai',
    react: '🎨',
    filename: __filename
}, async (conn, mek, m, { from, reply, q, text, args }) => {
    try {
        const prompt = (q || text || (Array.isArray(args) ? args.join(' ') : '') || '').trim();
        if (!prompt) {
            return reply('🎨 *AI Image Generator*\n\n📌 *Format:* .img prompt text\n\nExample:\n.img a red sports car in a neon city at night\n.img ek khubsurat pahari gaon, sunset');
        }
        await reply('⏳ Aap ki image bana raha hun, thoda intezaar karein...');
        const buffer = await generateImage(prompt);
        await conn.sendMessage(from, {
            image: buffer,
            caption: `🎨 *Prompt:* ${prompt}\n\n> *Powered by 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍*`
        }, { quoted: mek });
    } catch (error) {
        console.error('[AI-IMG] Error:', error && error.message);
        return reply(`❌ Image nahi ban saki.\n🔍 Wajah: ${error && error.message ? error.message : 'unknown error'}\nThodi dair baad dobara try karein.`);
    }
});
