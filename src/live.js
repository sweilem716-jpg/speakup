// Live voice: a real-time, interruptible voice call with the tutor.
//
// The browser streams microphone audio to the SpeakUp proxy (a Cloudflare
// Worker) which adds the Sophon API key server-side and forwards to
// Sophon-Realtime. Audio comes back as it is generated, so the tutor starts
// talking in about half a second and stops when the learner cuts in.
//
// If the socket cannot open or the proxy refuses, the caller falls back to the
// normal turn-based loop (browser speech recognition + Gemini + speech
// synthesis) and shows a short note.

const DEFAULT_URL = 'wss://speakup-live.sweilem716.workers.dev/realtime';
const MODEL = 'sophon-realtime-flash';
const INPUT_RATE = 16000;
const OUTPUT_RATE = 24000;
const SESSION_LIMIT_MS = 9.5 * 60 * 1000; // trial sessions are capped at 10 min

export function liveUrl() {
    try { return localStorage.getItem('speakup.liveUrl') || DEFAULT_URL; } catch (e) { return DEFAULT_URL; }
}

let session = null;

export function isLive() { return !!(session && session.wanted); }

function b64(int16) {
    const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
    let s = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(s);
}

function fromB64(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return new Int16Array(out.buffer);
}

export async function startLive({ instructions, voice = 'chelsie', onStatus, onReplyDelta, onReply, onError, onReconnect } = {}) {
    if (session) stopLive();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('this browser has no microphone access');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });

    const AC = window.AudioContext || window.webkitAudioContext;
    const inCtx = new AC({ sampleRate: INPUT_RATE });
    const outCtx = new AC({ sampleRate: OUTPUT_RATE });
    try { await inCtx.resume(); } catch (e) {}
    try { await outCtx.resume(); } catch (e) {}

    const src = inCtx.createMediaStreamSource(stream);
    const proc = inCtx.createScriptProcessor(2048, 1, 1);
    const mute = inCtx.createGain();
    mute.gain.value = 0;
    src.connect(proc);
    proc.connect(mute);
    mute.connect(inCtx.destination);

    const self = {
        wanted: true,
        ws: null,
        stream,
        inCtx,
        outCtx,
        proc,
        src,
        mute,
        voice,
        instructions,
        startedAt: Date.now(),
        playAt: 0,
        playing: [],
        reply: '',
        timer: null,
        retries: 0,
        onStatus, onReplyDelta, onReply, onError, onReconnect,
    };
    session = self;

    const status = (s) => { if (self.onStatus) { try { self.onStatus(s); } catch (e) {} } };
    const fail = (m) => { if (self.onError) { try { self.onError(m); } catch (e) {} } };

    function flushAudio() {
        for (const node of self.playing) { try { node.stop(); } catch (e) {} }
        self.playing.length = 0;
        self.playAt = 0;
    }

    function playChunk(b64data, rate) {
        const pcm = fromB64(b64data);
        if (!pcm.length) return;
        const buf = self.outCtx.createBuffer(1, pcm.length, rate || OUTPUT_RATE);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < pcm.length; i += 1) ch[i] = pcm[i] / 32768;
        const node = self.outCtx.createBufferSource();
        node.buffer = buf;
        node.connect(self.outCtx.destination);
        const now = self.outCtx.currentTime;
        if (self.playAt < now + 0.05) self.playAt = now + 0.12; // ~120 ms of buffer
        node.start(self.playAt);
        self.playAt += buf.duration;
        self.playing.push(node);
        node.onended = () => {
            const i = self.playing.indexOf(node);
            if (i >= 0) self.playing.splice(i, 1);
        };
    }

    proc.onaudioprocess = (ev) => {
        if (!self.wanted || !self.ws || self.ws.readyState !== 1) return;
        const input = ev.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);
        for (let i = 0; i < input.length; i += 1) {
            const v = Math.max(-1, Math.min(1, input[i]));
            pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
        }
        try {
            self.ws.send(JSON.stringify({
                type: 'input_audio_buffer.append',
                audio: b64(pcm),
                sample_rate_hz: self.inCtx.sampleRate,
            }));
        } catch (e) { /* socket closing */ }
    };

    function handle(ev) {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        const t = msg.type;
        if (t === 'session.created' || t === 'session.updated') {
            status('live');
        } else if (t === 'input_audio_buffer.speech_started') {
            status('hearing');
        } else if (t === 'response.created') {
            self.reply = '';
            status('speaking');
        } else if (t === 'response.output_audio.delta') {
            playChunk(msg.delta, msg.sample_rate_hz);
        } else if (t === 'response.output_audio_transcript.delta') {
            self.reply += msg.delta || '';
            if (self.onReplyDelta) { try { self.onReplyDelta(self.reply); } catch (e) {} }
        } else if (t === 'audio.cancelled') {
            flushAudio();
            status('live');
        } else if (t === 'response.done') {
            const text = self.reply.trim();
            self.reply = '';
            if (text && self.onReply) { try { self.onReply(text); } catch (e) {} }
            status('live');
        } else if (t === 'error') {
            const code = (msg.error && msg.error.code) || 'error';
            const detail = (msg.error && (msg.error.message || msg.error.code)) || 'unknown error';
            if (code === 'insufficient_quota') {
                self.wanted = false;
                fail('The Sophon trial credit is used up, so live voice is off. Turn-based replies still work.');
            } else if (code === 'session_time_limit' || code === 'idle_timeout') {
                status('reconnecting');
            } else {
                fail('Live voice: ' + String(detail).slice(0, 120));
            }
        }
    }

    function connect() {
        let ws;
        try { ws = new WebSocket(liveUrl() + '?model=' + MODEL); } catch (e) {
            fail('Live voice could not open: ' + (e && e.message ? e.message : e));
            return;
        }
        self.ws = ws;
        ws.onopen = () => {
            self.retries = 0;
            ws.send(JSON.stringify({
                type: 'session.update',
                session: {
                    voice: self.voice,
                    instructions: self.instructions,
                    input_audio_format: 'pcm16',
                    output_audio_format: 'pcm16',
                    turn_detection: { type: 'server_vad' },
                    extra_body: { language: 'en' },
                },
            }));
        };
        ws.onmessage = handle;
        ws.onerror = () => { /* onclose follows */ };
        ws.onclose = () => {
            self.ws = null;
            if (!self.wanted) return;
            if (Date.now() - self.startedAt > SESSION_LIMIT_MS || self.retries < 3) {
                self.retries += 1;
                status('reconnecting');
                setTimeout(() => { if (self.wanted) connect(); }, 600);
            } else {
                self.wanted = false;
                fail('Live voice dropped and could not reconnect. Turn-based replies still work.');
            }
        };
    }

    connect();
    status('connecting');
    return self;
}

export function stopLive() {
    const self = session;
    session = null;
    if (!self) return;
    self.wanted = false;
    try { if (self.ws) self.ws.close(); } catch (e) {}
    try { self.proc.disconnect(); } catch (e) {}
    try { self.src.disconnect(); } catch (e) {}
    try { self.mute.disconnect(); } catch (e) {}
    try { self.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    for (const node of self.playing) { try { node.stop(); } catch (e) {} }
    try { self.inCtx.close(); } catch (e) {}
    try { self.outCtx.close(); } catch (e) {}
}
