// Everything the app remembers: level, repeated mistakes, session history.

const KEY = 'speakup.v1';

const blank = () => ({
    level: 'B1',
    voice: 'Joanna',
    rate: 1,
    name: 'Sam',
    sessions: 0,
    turns: 0,
    mistakes: {},
    history: [],
});

function read() {
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return blank();
        return { ...blank(), ...JSON.parse(raw) };
    } catch (e) {
        return blank();
    }
}

export const store = {
    get data() { return read(); },
    save(patch) {
        const next = { ...read(), ...patch };
        try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { /* private mode */ }
        return next;
    },
    // A mistake is the same mistake when the fix is the same fix.
    addCorrections(list) {
        const d = read();
        const now = Date.now();
        for (const c of list || []) {
            if (!c || !c.better) continue;
            const k = (c.tag || 'grammar') + '|' + String(c.better).toLowerCase().trim();
            const prev = d.mistakes[k];
            d.mistakes[k] = {
                said: c.said || (prev && prev.said) || '',
                better: c.better,
                why: c.why || (prev && prev.why) || '',
                tag: c.tag || 'grammar',
                count: (prev ? prev.count : 0) + 1,
                first: prev ? prev.first : now,
                last: now,
            };
        }
        try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
    },
    repeated(min = 2) {
        const d = read();
        return Object.values(d.mistakes).filter((m) => m.count >= min).sort((a, b) => b.count - a.count);
    },
    topMistakes(n = 8) {
        const d = read();
        return Object.values(d.mistakes).sort((a, b) => b.count - a.count || b.last - a.last).slice(0, n);
    },
    finishSession(turns) {
        const d = read();
        d.sessions += 1;
        d.turns += turns;
        d.history.unshift({ ts: Date.now(), turns });
        d.history = d.history.slice(0, 30);
        try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
    },
    reset() {
        try { localStorage.removeItem(KEY); } catch (e) {}
    },
};
