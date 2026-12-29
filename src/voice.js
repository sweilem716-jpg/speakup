// Voice in and voice out. Recording uses the browser microphone; transcription and
// speech use Puter's AI (no API key). Browser speech is the fallback.

const puterReady = () => typeof window.puter !== 'undefined' && window.puter.ai;

export function canRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

let current = null;

export async function startRecording() {
    if (!canRecord()) throw new Error('This browser cannot record audio. Use the Type button instead.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const chunks = [];
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => {
        rec.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            resolve(new Blob(chunks, { type: mime || 'audio/webm' }));
        };
    });
    rec.start();
    current = {
        stop: () => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} return stopped; },
        startedAt: Date.now(),
    };
    return current;
}

export function isRecording() { return !!current; }

export async function transcribe(blob) {
    if (!puterReady()) throw new Error('The AI library did not load. Check your connection and reload.');
    const res = await window.puter.ai.speech2txt(blob, { provider: 'openai', language: 'en' });
    if (typeof res === 'string') return res.trim();
    if (res && typeof res.text === 'string') return res.text.trim();
    if (res && res.message && typeof res.message.content === 'string') return res.message.content.trim();
    if (res && res.result && typeof res.result.text === 'string') return res.result.text.trim();
    const s = JSON.stringify(res);
    return s && s !== '{}' ? s : '';
}

let audioEl = null;

export function stopSpeaking() {
    try { if (audioEl) { audioEl.pause(); audioEl = null; } } catch (e) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
}

export async function speak(text, { voice = 'Joanna', rate = 1 } = {}) {
    if (!text) return;
    stopSpeaking();
    if (puterReady()) {
        try {
            const audio = await window.puter.ai.txt2speech(text, { provider: 'aws-polly', voice });
            const el = audio && audio.play ? audio : (typeof audio === 'string' ? new Audio(audio) : null);
            if (el) {
                audioEl = el;
                if ('playbackRate' in el) el.playbackRate = rate;
                await el.play();
                return;
            }
        } catch (e) { /* fall through to browser speech */ }
    }
    if (window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US';
        u.rate = rate;
        const voices = window.speechSynthesis.getVoices();
        const pick = voices.find((v) => /en[-_]US/i.test(v.lang) && /female|samantha|zira|google us/i.test(v.name)) || voices.find((v) => /en[-_]US/i.test(v.lang));
        if (pick) u.voice = pick;
        window.speechSynthesis.speak(u);
    }
}
