import { TOPICS, LEVELS } from './topics.js?v=7';
import { store } from './store.js?v=7';
import { coach, debrief, savedKey } from './tutor.js?v=7';
import { startRecording, transcribe, speak, stopSpeaking, canRecord, hasRecognition, listen } from './voice.js?v=7';
import { startLive, stopLive } from './live.js?v=7';

const app = document.getElementById('app');

const state = {
    view: 'home',
    level: store.data.level,
    topic: null,
    turns: [],
    busy: false,
    rec: null,
    recStart: 0,
    ticker: null,
    typeMode: false,
    listening: false,
    listener: null,
    partial: '',
    sessionCorrections: [],
    lastHint: '',
    banner: '',
    focus: null,
    live: false,
    liveStatus: '',
    livePartial: '',
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const topicById = (id) => TOPICS.find((t) => t.id === id) || TOPICS[0];

function levelNote() {
    const l = LEVELS.find((x) => x.id === state.level);
    return l ? l.note : '';
}

/* ---------- views ---------- */

function homeView() {
    const d = store.data;
    const repeated = store.repeated(2);
    return `
    <header class="top">
        <div class="brand"><span class="dot"></span> SpeakUp</div>
        <div class="chips">
            <button class="chip" data-action="level">${esc(state.level)} ▾</button>
            <button class="chip" data-action="mistakes">Mistakes${repeated.length ? ` <b>${repeated.length}</b>` : ''}</button>
            <button class="chip" data-action="settings" aria-label="Settings">⚙</button>
        </div>
    </header>
    <main class="home">
        <h1>Talk English out loud.<br><span>It answers back.</span></h1>
        <p class="sub">Pick a topic, press the mic and speak. You get a spoken reply, your mistakes fixed, and a list of the ones you keep repeating.</p>
        ${d.sessions ? `<p class="stats">${d.sessions} session${d.sessions === 1 ? '' : 's'} · ${d.turns} turns spoken · ${repeated.length} repeated mistake${repeated.length === 1 ? '' : 's'}</p>` : ''}
        ${repeated.length ? `<button class="focus" data-action="focus">
            <span class="focus-t">Practise your ${repeated.length} repeated mistake${repeated.length === 1 ? '' : 's'}</span>
            <span class="focus-s">${esc(repeated[0].said || '')} → ${esc(repeated[0].better)}</span>
        </button>` : ''}
        <div class="topics">
            ${TOPICS.map((t) => `<button class="topic" data-action="start" data-topic="${t.id}">
                <span class="emoji">${t.emoji}</span>
                <span class="t-title">${esc(t.title)}</span>
                <span class="t-line">${esc(t.line)}</span>
            </button>`).join('')}
        </div>
        <p class="foot">Level ${esc(state.level)} — ${esc(levelNote())}. <button class="link" data-action="level">Change</button></p>
        <p class="foot tiny">${savedKey() ? 'Engine: your Gemini key — instant replies.' : 'Engine: free fallback, about one reply a minute. <button class="link" data-action="settings">Add a free Gemini key</button> for instant replies.'}</p>
        <p class="foot tiny">Free and open source. Voice in and out runs in your browser.</p>
    </main>`;
}

function sessionView() {
    const t = state.topic;
    return `
    <header class="top session-top">
        <button class="icon" data-action="home" aria-label="Back">‹</button>
        <div class="st-title"><b>${esc(t.title)}</b><span>${esc(state.level)} · ${esc(t.line)}</span></div>
        <button class="icon end" data-action="end">End</button>
    </header>
    <main class="chat" id="chat">
        ${state.turns.map(bubble).join('')}
        ${state.busy ? `<div class="bubble tutor thinking"><i></i><i></i><i></i></div>` : ''}
    </main>
    <div class="coach" id="coach"></div>
    <div class="bar">
        ${state.live || state.liveStatus === 'connecting' ? `
        <button class="mic on" data-action="live" aria-label="Stop live voice">
            <span class="mic-icon"></span>
        </button>
        <div class="mic-hint">Live voice — just talk, or tap to stop</div>` : state.typeMode ? `
        <form class="typebar" data-action="send-form">
            <input id="typed" autocomplete="off" placeholder="Type in English…" />
            <button type="submit" class="send">Send</button>
        </form>` : `
        <button class="mic ${(state.rec || state.listening) ? 'on' : ''}" data-action="mic" aria-label="Talk">
            <span class="mic-icon"></span>
            <span class="mic-timer" id="timer">${state.rec ? '0:00' : ''}</span>
        </button>
        <div class="mic-hint">${(state.rec || state.listening) ? 'Tap to stop' : state.busy ? 'Thinking…' : 'Tap to talk'}</div>`}
        <div class="bar-row">
            <button class="mini" data-action="type">${state.typeMode ? '🎙 Voice' : '⌨ Type'}</button>
            <button class="mini" data-action="hint">💡 Hint</button>
            <button class="mini" data-action="replay">🔁 Repeat</button>
            <button class="mini${state.live ? ' live-on' : ''}" data-action="live">${state.live ? '⏹ Live' : '🎧 Live'}</button>
        </div>
    </div>`;
}

function bubble(m) {
    if (m.role === 'user') return `<div class="bubble user">${esc(m.text)}</div>`;
    if (m.role === 'note') return `<div class="note">${m.text}</div>`;
    return `<div class="bubble tutor">${esc(m.text)}</div>`;
}

function mistakesView() {
    const all = store.topMistakes(40);
    const repeated = all.filter((m) => m.count >= 2);
    const once = all.filter((m) => m.count < 2);
    const row = (m) => `<li class="mk">
        <div class="mk-line"><span class="said">${esc(m.said || '—')}</span> <span class="arrow">→</span> <span class="better">${esc(m.better)}</span></div>
        ${m.why ? `<div class="why">${esc(m.why)}</div>` : ''}
        <div class="mk-meta"><span class="tag">${esc(m.tag)}</span>${m.count > 1 ? `<span class="count">${m.count}×</span>` : ''}</div>
    </li>`;
    return `
    <header class="top">
        <button class="icon" data-action="home" aria-label="Back">‹</button>
        <div class="st-title"><b>Your mistakes</b><span>${all.length} recorded · ${repeated.length} repeated</span></div>
        <button class="icon" data-action="reset" aria-label="Clear">🗑</button>
    </header>
    <main class="list">
        ${repeated.length ? `<button class="focus" data-action="focus"><span class="focus-t">Drill the ${repeated.length} that repeat</span><span class="focus-s">A session built from your own errors</span></button>` : ''}
        ${repeated.length ? `<h2 class="h2">Repeated <span>${repeated.length}</span></h2><ul class="mks">${repeated.map(row).join('')}</ul>` : ''}
        ${once.length ? `<h2 class="h2">Happened once <span>${once.length}</span></h2><ul class="mks">${once.map(row).join('')}</ul>` : ''}
        ${!all.length ? `<p class="empty">Nothing here yet. Do one session and your mistakes land here, with a count each time the same one comes back.</p>` : ''}
    </main>`;
}


function settingsView() {
    const key = savedKey();
    return `
    <header class="top">
        <button class="icon" data-action="home" aria-label="Back">‹</button>
        <div class="st-title"><b>Settings</b><span>Engine, voice, data</span></div>
    </header>
    <main class="home">
        <h1 style="font-size:22px;margin-top:6px">Instant replies</h1>
        <p class="sub">The app answers through a free public engine that allows about one reply a minute. A free Google Gemini key removes that wait: it is instant and still free.</p>
        <ol class="steps">
            <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></li>
            <li>Tap <b>Create API key</b> and copy it</li>
            <li>Paste it here and save</li>
        </ol>
        <form class="keyform" data-action="save-key">
            <input id="apikey" type="password" autocomplete="off" spellcheck="false" placeholder="${key ? 'Key saved — paste a new one to replace' : 'Paste your Gemini key'}" />
            <button class="send" type="submit">Save</button>
        </form>
        ${key ? '<button class="mini" data-action="clear-key" style="margin-top:10px">Remove saved key</button>' : ''}
        <h2 class="h2" style="margin-top:26px">Data</h2>
        <p class="sub">Your mistakes and level are stored in this browser only. Nothing is sent anywhere except the text of each turn.</p>
        <button class="mini" data-action="reset">Clear all my data</button>
    </main>`;
}

/* ---------- render ---------- */

function render() {
    stopSpeaking();
    if (state.view === 'home') app.innerHTML = homeView();
    else if (state.view === 'session') app.innerHTML = sessionView();
    else if (state.view === 'settings') app.innerHTML = settingsView();
    else app.innerHTML = mistakesView();
    if (state.banner) {
        const b = document.createElement('div');
        b.className = 'banner';
        b.textContent = state.banner;
        b.addEventListener('click', () => { state.banner = ''; b.remove(); });
        app.appendChild(b);
    }
    if (state.view === 'session') {
        renderCoach();
        const chat = document.getElementById('chat');
        if (chat) chat.scrollTop = chat.scrollHeight;
    }
}

function renderCoach() {
    const el = document.getElementById('coach');
    if (!el) return;
    if (state.live || state.liveStatus === 'connecting') {
        const label = state.livePartial
            ? '<b>Tutor:</b> ' + esc(state.livePartial)
            : state.liveStatus === 'hearing' ? '<b>Hearing you…</b>'
            : state.liveStatus === 'speaking' ? '<b>Tutor is speaking…</b>'
            : state.liveStatus === 'reconnecting' ? '<b>Reconnecting…</b>'
            : state.liveStatus === 'connecting' ? '<b>Connecting live voice…</b>'
            : '<b>Live voice on.</b> Just talk — it answers while you speak.';
        el.innerHTML = `<div class="hint" id="live">${label}</div>`;
        return;
    }
    if (state.partial) {
        el.innerHTML = `<div class="hint" id="live"><b>Listening:</b> ${esc(state.partial)}</div>`;
        return;
    }
    const last = state.sessionCorrections.slice(-1)[0];
    if (!last || !last.length) {
        el.innerHTML = state.lastHint ? `<div class="hint"><b>Try:</b> ${esc(state.lastHint)}</div>` : '';
        return;
    }
    el.innerHTML = `<div class="fix"><div class="fix-h">Fixed for you</div>${last.map((c) => `
        <div class="fix-row"><div><span class="said">${esc(c.said || '')}</span> <span class="arrow">→</span> <span class="better">${esc(c.better)}</span></div>
        ${c.why ? `<div class="why">${esc(c.why)}</div>` : ''}</div>`).join('')}</div>`;
}

/* ---------- session logic ---------- */

async function startSession(topicId, focus) {
    stopLive();
    state.live = false;
    state.liveStatus = '';
    state.livePartial = '';
    const t = topicById(topicId);
    state.view = 'session';
    state.topic = t;
    state.turns = [];
    state.sessionCorrections = [];
    state.lastHint = '';
    state.focus = focus || null;
    state.busy = false;
    render();
    const opener = focus && focus.length
        ? `Let us work on the mistakes you repeat. Say this correctly: "${focus[0].better}".`
        : t.opener;
    state.turns.push({ role: 'assistant', text: opener });
    render();
    speak(opener, { voice: store.data.voice, rate: store.data.rate });
}

async function handleUserText(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    state.turns.push({ role: 'user', text: clean });
    state.busy = true;
    render();
    try {
        const history = state.turns
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .slice(0, -1)
            .map((m) => ({ role: m.role, content: m.text }));
        const out = await coach({
            level: state.level,
            topic: state.topic,
            history,
            userText: clean,
            repeated: store.repeated(2),
            name: store.data.name,
        });
        state.turns.push({ role: 'assistant', text: out.reply });
        state.sessionCorrections.push(out.corrections);
        state.lastHint = out.hint || '';
        if (out.corrections.length) {
            const before = new Set(Object.keys(store.data.mistakes));
            store.addCorrections(out.corrections);
            const repeatedNow = store.repeated(2);
            if (repeatedNow.length) {
                const hot = repeatedNow.find((m) => out.corrections.some((c) => c.better && c.better.toLowerCase().trim() === String(m.better).toLowerCase().trim()));
                if (hot) state.turns.push({ role: 'note', text: `You have now made this one <b>${hot.count}</b> times: ${esc(hot.better)}` });
            }
            void before;
        }
        state.busy = false;
        render();
        speak(out.reply, { voice: store.data.voice, rate: store.data.rate });
    } catch (e) {
        state.busy = false;
        state.banner = 'Could not reach the tutor: ' + (e && (e.message || e)).toString().slice(0, 140) + ' — tap to dismiss and try again.';
        render();
    }
}

async function toggleMic() {
    if (state.busy) return;
    if (state.listening) {
        try { state.listener.stop(); } catch (e) {}
        return;
    }
    stopSpeaking();
    if (hasRecognition()) {
        state.listening = true;
        state.partial = '';
        render();
        try {
            state.listener = listen({
                onPartial: (t) => {
                    state.partial = t;
                    const el = document.getElementById('live');
                    if (el) el.innerHTML = '<b>Listening:</b> ' + esc(t);
                },
                onEnd: async (text) => {
                    state.listening = false;
                    state.listener = null;
                    state.partial = '';
                    render();
                    if (text) await handleUserText(text);
                    else { state.banner = 'I did not catch that. Tap the mic and try again, a little closer.'; render(); }
                },
                onError: (err) => {
                    state.listening = false;
                    state.listener = null;
                    state.partial = '';
                    state.banner = (err === 'not-allowed' || err === 'service-not-allowed')
                        ? 'The microphone is blocked. Allow the mic for this site in Chrome, or use Type.'
                        : 'Microphone error: ' + err;
                    render();
                },
            });
        } catch (e) {
            state.listening = false;
            state.banner = (e && (e.message || e)).toString().slice(0, 160);
            render();
        }
        return;
    }
    if (state.rec) {
        const rec = state.rec;
        state.rec = null;
        clearInterval(state.ticker);
        const blob = await rec.stop();
        state.banner = 'Listening…';
        render();
        try {
            const text = await transcribe(blob);
            state.banner = '';
            if (!text) { state.banner = 'I did not catch that. Try again, a bit closer to the mic.'; render(); return; }
            await handleUserText(text);
        } catch (e) {
            state.banner = 'Could not hear that: ' + (e && (e.message || e)).toString().slice(0, 140);
            render();
        }
        return;
    }
    try {
        stopSpeaking();
        state.rec = await startRecording();
        state.recStart = Date.now();
        render();
        state.ticker = setInterval(() => {
            const el = document.getElementById('timer');
            if (!el) return;
            const s = Math.floor((Date.now() - state.recStart) / 1000);
            el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
            if (s >= 45) toggleMic();
        }, 250);
    } catch (e) {
        state.rec = null;
        state.banner = (e && e.name === 'NotAllowedError')
            ? 'The microphone is blocked. Allow the mic for this site in Chrome, or use Type.'
            : 'Microphone error: ' + (e && (e.message || e)).toString().slice(0, 140);
        render();
    }
}

async function endSession() {
    stopSpeaking();
    stopLive();
    state.live = false;
    state.liveStatus = '';
    state.livePartial = '';
    const turns = state.turns.filter((t) => t.role === 'user').length;
    const flat = state.sessionCorrections.flat();
    store.finishSession(turns);
    state.view = 'home';
    render();
    if (!turns) return;
    try {
        const text = await debrief({ level: state.level, topic: state.topic, corrections: flat, turns });
        if (text) {
            state.banner = 'Session debrief: ' + text;
            render();
            speak(text, { voice: store.data.voice, rate: store.data.rate });
        }
    } catch (e) { /* keep quiet */ }
}

/* ---------- live voice (Sophon-Realtime through the proxy) ---------- */

function liveInstructions() {
    const t = state.topic || TOPICS[0];
    const repeated = store.repeated(2).slice(0, 4);
    const lines = [
        'You are SpeakUp, a warm English conversation tutor on a live voice call with an Egyptian learner of English.',
        `Situation: ${t.title}. ${t.line}`,
        `Level: ${state.level} (${levelNote()}). Speak English at that level.`,
        'Keep every reply to one or two short sentences, then hand the turn back with a question. Never read out JSON, lists or markdown.',
        'When the learner makes a clear grammar or word-choice mistake, add one short correction out loud right after your reply, like "Small fix: I went there yesterday.", then carry on.',
        repeated.length ? 'They keep repeating these mistakes, so watch for them: ' + repeated.map((m) => `${m.said || ''} -> ${m.better}`).join('; ') + '.' : '',
        'If you hear silence, stay quiet. Do not fill the gap.',
    ];
    return lines.filter(Boolean).join(' ');
}

async function toggleLive() {
    if (state.live) {
        stopLive();
        state.live = false;
        state.liveStatus = '';
        state.livePartial = '';
        render();
        return;
    }
    stopSpeaking();
    if (state.listener) { try { state.listener.stop(); } catch (e) {} state.listener = null; }
    if (state.rec) { try { await state.rec.stop(); } catch (e) {} state.rec = null; }
    clearInterval(state.ticker);
    state.listening = false;
    state.partial = '';
    state.typeMode = false;
    state.busy = false;
    state.liveStatus = 'connecting';
    render();
    try {
        await Promise.race([
            startLive({
            instructions: liveInstructions(),
            onStatus: (s) => {
                state.liveStatus = s;
                if (s === 'reconnecting') {
                    const el = document.getElementById('live');
                    if (el) el.innerHTML = '<b>Reconnecting…</b>';
                }
            },
            onReplyDelta: (text) => {
                state.livePartial = text;
                const el = document.getElementById('live');
                if (el) el.innerHTML = '<b>Tutor:</b> ' + esc(text);
            },
            onReply: (text) => {
                state.livePartial = '';
                state.turns.push({ role: 'assistant', text });
                render();
            },
            onError: (m) => {
                stopLive();
                state.live = false;
                state.liveStatus = '';
                state.livePartial = '';
                state.banner = m;
                render();
            },
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('the microphone did not start — check the mic permission')), 12000)),
        ]);
        state.live = true;
        render();
    } catch (e) {
        stopLive();
        state.live = false;
        state.liveStatus = '';
        state.banner = 'Live voice could not start (' + String((e && e.message) || e).slice(0, 110) + '). Use the mic button instead.';
        render();
    }
}

/* ---------- events ---------- */

app.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'start') { await startSession(el.dataset.topic); return; }
    if (action === 'focus') {
        const repeated = store.repeated(2);
        await startSession('free', repeated.length ? repeated : store.topMistakes(5));
        return;
    }
    if (action === 'mic') { await toggleMic(); return; }
    if (action === 'live') { await toggleLive(); return; }
    if (action === 'type') { state.typeMode = !state.typeMode; render(); return; }
    if (action === 'hint') {
        state.banner = state.lastHint ? 'Try saying: ' + state.lastHint : 'Speak first, then I will give you a line.';
        render();
        return;
    }
    if (action === 'replay') {
        const lastTutor = [...state.turns].reverse().find((m) => m.role === 'assistant');
        if (lastTutor) speak(lastTutor.text, { voice: store.data.voice, rate: store.data.rate });
        return;
    }
    if (action === 'end') { await endSession(); return; }
    if (action === 'home') {
        stopSpeaking();
        stopLive();
        state.live = false;
        state.liveStatus = '';
        state.livePartial = '';
        try { if (state.listener) state.listener.stop(); } catch (e) {}
        state.listener = null; state.listening = false; state.partial = '';
        state.view = 'home'; render(); return;
    }
    if (action === 'mistakes') { state.view = 'mistakes'; render(); return; }
    if (action === 'settings') { state.view = 'settings'; render(); return; }
    if (action === 'clear-key') {
        try { localStorage.removeItem('speakup.key'); } catch (e) {}
        state.banner = 'Key removed. The app is back on the slow free engine.';
        render();
        return;
    }
    if (action === 'reset') {
        if (confirm('Clear all your recorded mistakes and stats?')) { store.reset(); state.level = store.data.level; render(); }
        return;
    }
    if (action === 'level') {
        const i = LEVELS.findIndex((l) => l.id === state.level);
        const next = LEVELS[(i + 1) % LEVELS.length];
        state.level = next.id;
        store.save({ level: next.id });
        state.banner = `Level ${next.id}: ${next.note}`;
        render();
        return;
    }
});

app.addEventListener('submit', async (ev) => {
    const keyForm = ev.target.closest('[data-action="save-key"]');
    if (keyForm) {
        ev.preventDefault();
        const input = keyForm.querySelector('#apikey');
        const v = input ? input.value.trim() : '';
        if (!v) return;
        try { localStorage.setItem('speakup.key', v); } catch (e) {}
        state.view = 'home';
        state.banner = 'Key saved. Replies are instant now.';
        render();
        return;
    }
    const form = ev.target.closest('[data-action="send-form"]');
    if (!form) return;
    ev.preventDefault();
    const input = form.querySelector('#typed');
    const text = input ? input.value : '';
    if (!text.trim()) return;
    input.value = '';
    await handleUserText(text);
});

render();
