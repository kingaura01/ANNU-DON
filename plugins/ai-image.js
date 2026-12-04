'use strict';

// 🎨 ANNU-DON — AI Image Generator (.img)
// Format: .img prompt text
// Example: .img a red sports car in a neon city at night
// Providers (jo pehle available ho, wahi chalta hai):
//   1) Hugging Face — Railway Variables mein HF_TOKEN (free tier image models)
//   2) Gemini — Railway Variables mein GEMINI_API_KEY (models khud detect hote hain)
//   3) Pollinations — keyless public endpoint (kabhi 402/503 deta hai, is liye
//      retries ke saath last-resort fallback ke tor par)

const { waqar } = require('../waqar');

const GEN_TIMEOUT_MS = 90000;
const HF_TIMEOUT_MS = 120000;
const HF_MODELS = ['black-forest-labs/FLUX.1-schnell', 'stabilityai/stable-diffusion-xl-base-1.0'];

// ============================ HUGGING FACE ============================

async function generateWithHFModel(prompt, token, model) {
    const url = `https://router.huggingface.co/hf-inference/models/${model}`;
    // Model kabhi kabhi "loading" hota hai (503) — ek dafa intezaar karke dobara try.
    for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), HF_TIMEOUT_MS);
        try {
            const res = await fetch(url, {
                method: 'POST',
                signal: controller.signal,
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    'User-Agent': 'ANNU-DON-Bot'
                },
                body: JSON.stringify({ inputs: prompt })
            });
            const type = res.headers.get('content-type') || '';
            if (res.ok && type.startsWith('image/')) {
                const buffer = Buffer.from(await res.arrayBuffer());
                if (buffer.length) return buffer;
                throw new Error('HF ne khaali image bheji');
            }
            let detail = '';
            try {
                const errJson = await res.json();
                detail = (errJson && (errJson.error || errJson.message)) || '';
                if (res.status === 503 && attempt === 0) {
                    const waitSec = Math.min(Number(errJson.estimated_time) || 20, 60);
                    console.error(`[AI-IMG] HF ${model} loading, ${waitSec}s wait...`);
                    await new Promise(r => setTimeout(r, waitSec * 1000));
                    continue;
                }
            } catch (e) { /* ignore parse errors */ }
            throw new Error(`HF error (${res.status})${detail ? ': ' + String(detail).slice(0, 200) : ''}`);
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error('HF model load nahi hua (503)');
}

async function generateViaHF(prompt) {
    const token = process.env.HF_TOKEN;
    if (!token) throw new Error('HF_TOKEN set nahi hai');
    let lastError = null;
    for (const model of HF_MODELS) {
        try {
            return await generateWithHFModel(prompt, token, model);
        } catch (error) {
            lastError = error;
            const msg = (error && error.message) || '';
            // 410 = model deprecated on hf-inference — doosra model try karna hai,
            // warna pehle model ki wajah se poora HF provider ruk jata hai
            // (live logs 2026-12-05: FLUX 410 par SDXL kabhi try hi nahi hua).
            if (!/\(429\)|\(402\)|\(404\)|\(410\)|\(503\)/.test(msg)) throw error;
            console.error(`[AI-IMG] HF ${model} failed (${msg.slice(0, 80)}), trying next...`);
        }
    }
    throw lastError || new Error('HF ne image nahi bheji');
}

// ============================ GEMINI ============================

// Model ke naam guess nahi karte — bot khud Google se poochta hai ke is key par
// kaun se image models available hain, phir unhi ko ek ek karke try karta hai.
const PREFERRED = ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];
let cachedModels = null;

async function getImageModels(key) {
    if (cachedModels && cachedModels.length) return cachedModels;
    try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
            headers: { 'x-goog-api-key': key, 'User-Agent': 'ANNU-DON-Bot' }
        });
        if (!res.ok) throw new Error('list models failed (' + res.status + ')');
        const data = await res.json();
        const names = (data.models || [])
            .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
            .map(m => String(m.name || '').replace(/^models\//, ''))
            .filter(n => n.toLowerCase().includes('image'));
        names.sort((a, b) => {
            const ia = PREFERRED.indexOf(a), ib = PREFERRED.indexOf(b);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        if (names.length) {
            cachedModels = names;
            console.log('[AI-IMG] Available image models:', names.join(', '));
            return names;
        }
    } catch (e) {
        console.error('[AI-IMG] ListModels error:', e && e.message);
    }
    return PREFERRED.slice();
}

async function generateWithGeminiModel(prompt, key, model) {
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

async function generateViaGemini(prompt) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY set nahi hai');
    const models = await getImageModels(key);
    let lastError = null;
    for (const model of models) {
        try {
            return await generateWithGeminiModel(prompt, key, model);
        } catch (error) {
            lastError = error;
            const msg = (error && error.message) || '';
            if (!/\(429\)|\(404\)/.test(msg)) throw error;
            console.error(`[AI-IMG] ${model} failed (${msg.slice(0, 80)}), trying next model...`);
        }
    }
    throw lastError || new Error('Gemini ne image nahi bheji');
}

// ============================ POLLINATIONS (keyless) ============================

// Bina key ke chalta hai, lekin anonymous quota sakht hai: aksar 402/503 milta
// hai aur kabhi image. Is liye chand retries ke saath try karte hain — ek
// kamyab response hi kaafi hai. (Live test 2026-12-05: 3 requests mein 1 image.)
const POL_TIMEOUT_MS = 60000;
const POL_ATTEMPTS = 5;

async function generateViaPollinations(prompt) {
    let lastError = null;
    for (let attempt = 1; attempt <= POL_ATTEMPTS; attempt++) {
        const seed = Math.floor(Math.random() * 1000000);
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${seed}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), POL_TIMEOUT_MS);
        try {
            const res = await fetch(url, {
                signal: controller.signal,
                headers: { 'User-Agent': 'ANNU-DON-Bot' }
            });
            const type = res.headers.get('content-type') || '';
            if (res.ok && type.startsWith('image/')) {
                const buffer = Buffer.from(await res.arrayBuffer());
                if (buffer.length > 5000) return buffer;
                throw new Error('Pollinations ne bohat choti image bheji');
            }
            throw new Error(`Pollinations error (${res.status})`);
        } catch (error) {
            lastError = error;
            console.error(`[AI-IMG] Pollinations attempt ${attempt}/${POL_ATTEMPTS} failed: ${error && error.message}`);
            if (attempt < POL_ATTEMPTS) await new Promise(r => setTimeout(r, 4000));
        } finally {
            clearTimeout(timer);
        }
    }
    throw lastError || new Error('Pollinations ne image nahi bheji');
}

// ============================ ORCHESTRATOR ============================

async function generateImage(prompt) {
    const providers = [];
    if (process.env.HF_TOKEN) providers.push(['HuggingFace', generateViaHF]);
    // Pollinations Gemini se pehle: Mani ke Gemini account par image quota hai
    // hi nahi (har model 429), pehle try karne se sirf time zaya hota hai.
    providers.push(['Pollinations', generateViaPollinations]);
    if (process.env.GEMINI_API_KEY) providers.push(['Gemini', generateViaGemini]);
    let lastError = null;
    for (const [name, fn] of providers) {
        try {
            return await fn(prompt);
        } catch (error) {
            lastError = error;
            console.error(`[AI-IMG] Provider ${name} failed:`, error && error.message);
        }
    }
    throw lastError || new Error('Image nahi ban saki');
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
