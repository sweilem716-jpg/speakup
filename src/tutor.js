// The conversation brain. Calls an OpenAI-compatible endpoint that needs no API
// key (Pollinations), asking for strict JSON so the reply, the corrections and
// the next hint come back separately. Puter's chat is the fallback.

import { systemPrompt, summaryPrompt } from './topics.js';

const ENDPOINT = 'https://text.pollinations.ai/openai';
const MODEL = 'openai';

function textOf(res) {
    if (typeof res === 'string') return res;
    if (!res) return '';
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

async function ask(messages, { maxTokens = 600, temperature = 0.7 } = {}) {
    // 1) keyless endpoint
    try {
        const r = await fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: MODEL, messages, temperature, max_tokens: maxTokens }),
        });
        if (r.ok) {
            const j = await r.json();
            const t = textOf(j);
            if (t) return t;
        }
    } catch (e) { /* fall through */ }
    // 2) Puter chat
    if (window.puter && window.puter.ai) {
        const res = await window.puter.ai.chat(messages, { temperature, max_tokens: maxTokens });
        return textOf(res);
    }
    throw new Error('No AI endpoint answered. Check the connection and try again.');
}

export async function coach({ level, topic, history, userText, repeated, name }) {
    const messages = [{ role: 'system', content: systemPrompt({ level, topic, repeated, name }) }];
    for (const turn of history.slice(-8)) messages.push(turn);
    messages.push({ role: 'user', content: userText });
    const raw = await ask(messages, { temperature: 0.7, maxTokens: 600 });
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
    const raw = await ask([{ role: 'user', content: summaryPrompt({ level, topic, corrections, turns }) }], { temperature: 0.5, maxTokens: 220 });
    return String(raw || '').trim();
}
