// The conversation brain: Puter's chat models, asked for strict JSON so the app
// can show the reply, the corrections and the next hint separately.

import { systemPrompt, summaryPrompt } from './topics.js';

const ready = () => typeof window.puter !== 'undefined' && window.puter.ai;

function textOf(res) {
    if (typeof res === 'string') return res;
    if (!res) return '';
    if (res.message && res.message.content) {
        const c = res.message.content;
        if (typeof c === 'string') return c;
        if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : p.text || '')).join('');
    }
    if (typeof res.text === 'string') return res.text;
    if (res.result && typeof res.result === 'string') return res.result;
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

export async function coach({ level, topic, history, userText, repeated, name }) {
    if (!ready()) throw new Error('The AI library did not load. Check your connection and reload.');
    const messages = [{ role: 'system', content: systemPrompt({ level, topic, repeated, name }) }];
    for (const turn of history.slice(-8)) messages.push(turn);
    messages.push({ role: 'user', content: userText });
    const res = await window.puter.ai.chat(messages, { temperature: 0.7, max_tokens: 600 });
    const raw = textOf(res);
    const data = parseJson(raw);
    if (!data || !data.reply) {
        return { reply: raw.slice(0, 400) || 'Sorry, say that again?', corrections: [], hint: '' };
    }
    return {
        reply: String(data.reply || '').trim(),
        corrections: Array.isArray(data.corrections) ? data.corrections.filter((c) => c && c.better).slice(0, 4) : [],
        hint: String(data.hint || '').trim(),
    };
}

export async function debrief({ level, topic, corrections, turns }) {
    if (!ready()) return '';
    const res = await window.puter.ai.chat(summaryPrompt({ level, topic, corrections, turns }), { temperature: 0.5, max_tokens: 200 });
    return textOf(res).trim();
}
