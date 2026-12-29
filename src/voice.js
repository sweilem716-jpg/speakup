// Voice in and voice out, all in the browser.
// Speaking uses the browser's own speech recognition (free, no key, works in
// Chrome on Android). Recording + Puter transcription is the fallback for
// browsers without it. The tutor's voice is the browser's speech synthesis,
// with Puter's text-to-speech as a fallback.

export function hasRecognition() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function canRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

export function listen({ onPartial, onEnd, onError }) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw new Error('This browser cannot listen. Use the Type button.');
    const r = new SR();
    r.lang = 'en-US';
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = '';
    let done = false;
    r.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
            const chunk = e.results[i][0].transcript;
            if (e.results[i].isFinal) finalText += chunk;
            else interim += chunk;
        }
        if (onPartial) onPartial((finalText + ' ' + interim).trim());
    };
    r.onerror = (e) => {
        done = true;
        if (onError) onError(e && e.error ? e.error : 'speech error');
    };
    r.onend = () => {
        if (done) return;
        done = true;
        if (onEnd) onEnd(finalText.trim());
    };
    r.start();
    return { stop: () => { try { r.stop(); } catch (e) {} } };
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
    if (!(window.puter && window.puter.ai)) throw new Error('No transcription service available. Use Type.');
    const res = await window.puter.ai.speech2txt(blob, { provider: 'openai', language: 'en' });
    if (typeof res === 'string') return res.trim();
    if (res && typeof res.text === 'string') return res.text.trim();
    if (res && res.message && typeof res.message.content === 'string') return res.message.content.trim();
    return '';
}

let audioEl = null;

export function stopSpeaking() {
    try { if (audioEl) { audioEl.pause(); audioEl = null; } } catch (e) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
}

export async function speak(text, { voice = 'Joanna', rate = 1 } = {}) {
    if (!text) return;
    stopSpeaking();
    if (window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US';
        u.rate = rate;
        const voices = window.speechSynthesis.getVoices();
        const pick = voices.find((v) => /en[-_]US/i.test(v.lang) && /samantha|zira|google us english|female/i.test(v.name))
            || voices.find((v) => /en[-_]US/i.test(v.lang))
            || voices[0];
        if (pick) u.voice = pick;
        window.speechSynthesis.speak(u);
        return;
    }
    if (window.puter && window.puter.ai) {
        try {
            const audio = await window.puter.ai.txt2speech(text, { provider: 'aws-polly', voice });
            const el = audio && audio.play ? audio : (typeof audio === 'string' ? new Audio(audio) : null);
            if (el) { audioEl = el; await el.play(); }
        } catch (e) { /* silent */ }
    }
}
