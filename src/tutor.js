// The conversation brain. It asks for strict JSON so the reply, the
// corrections and the next hint arrive separately.
//
// Engines, in order:
//   1. Google Gemini with a key the learner saves in Settings (free tier, fast).
//   2. Puter's chat, if a Puter session exists (free, no key).
//   3. A keyless public endpoint, rate limited to about one reply a minute.

import { systemPrompt, summaryPrompt } from './topics.js';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const FALLBACK = 'https://text.pollinations.ai/openai';

export function savedKey() {
    try { return localStorage.getItem('speakup.key') || ''; } catch (e) { return ''; }
}

function textOf(res) {
    if (typeof res === 'string') return res;
    if (!res) return '';
    if (res.candidates && res.candidates[0]) {
        const parts = (res.candidates[0].content && res.candidates[0].content.parts) || [];
        return parts.map((p) => p.text || '').join('');
    }
    if (res.choices && res.choices[0] && res.choices[0].message) return res.choices[0].message.content || '';
    if (res.message && res.message.content) {
        const c = res.message.content;
        if (typeof c === 'string') return c;
        if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : p.text || '')).join('');
    }
    if (typeof res.text === 'string') return res.text;
    return JSON.stringify(res);
}

function parseJson(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
    try { return JSON.parse(s); } catch (e) { return null; }
}

function toGemini(messages) {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
    }));
    const body = { contents, generationConfig: { temperature: 0.7, maxOutputTokens: 900 } };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    return body;
}

async function viaGemini(messages, key) {
    const r = await fetch(`${GEMINI}?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toGemini(messages)),
    });
    if (!r.ok) {
        const t = await r.text();
        throw new Error('Gemini ' + r.status + ': ' + t.slice(0, 120));
    }
    return textOf(await r.json());
}

async function viaPuter(messages) {
    if (!(window.puter && window.puter.ai)) throw new Error('puter missing');
    const res = await window.puter.ai.chat(messages, { temperature: 0.7, max_tokens: 600 });
    return textOf(res);
}

async function viaFallback(messages, maxTokens) {
    const r = await fetch(FALLBACK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'openai', messages, temperature: 0.7, max_tokens: maxTokens }),
    });
    const body = await r.text();
    if (r.status === 402 || /FREE_LIMIT/.test(body)) {
        throw new Error('The free engine is busy for a moment (one reply a minute). Add your free Gemini key in Settings for instant replies.');
    }
    if (!r.ok) throw new Error('Engine ' + r.status);
    return textOf(JSON.parse(body));
}

async function ask(messages, { maxTokens = 600 } = {}) {
    const errors = [];
    const key = savedKey();
    if (key) {
        try { return await viaGemini(messages, key); } catch (e) { errors.push('gemini: ' + e.message); }
    }
    try { return await viaFallback(messages, maxTokens); } catch (e) { errors.push('free: ' + e.message); }
    try { return await viaPuter(messages); } catch (e) { errors.push('puter: ' + e.message); }
    throw new Error(errors[0] || 'No engine answered.');
}

export async function coach({ level, topic, history, userText, repeated, name }) {
    const messages = [{ role: 'system', content: systemPrompt({ level, topic, repeated, name }) }];
    for (const turn of history.slice(-8)) messages.push(turn);
    messages.push({ role: 'user', content: userText });
    const raw = await ask(messages, { maxTokens: 700 });
    const data = parseJson(raw);
    if (!data || !data.reply) {
        return { reply: String(raw || '').slice(0, 400) || 'Sorry, say that again?', corrections: [], hint: '' };
    }
    return {
        reply: String(data.reply || '').trim(),
        corrections: Array.isArray(data.corrections) ? data.corrections.filter((c) => c && c.better).slice(0, 4) : [],
        hint: String(data.hint || '').trim(),
    };
}

export async function debrief({ level, topic, corrections, turns }) {
    const raw = await ask([{ role: 'user', content: summaryPrompt({ level, topic, corrections, turns }) }], { maxTokens: 300 });
    return String(raw || '').trim();
}
