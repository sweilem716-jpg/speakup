// Topics, levels and the tutor's instructions.

export const LEVELS = [
    { id: 'A2', label: 'A2', note: 'Simple sentences, slow and clear' },
    { id: 'B1', label: 'B1', note: 'Everyday conversation, normal speed' },
    { id: 'B2', label: 'B2', note: 'Fluent talk, richer words' },
    { id: 'C1', label: 'C1', note: 'Natural pace, idioms, nuance' },
];

export const TOPICS = [
    { id: 'smalltalk', emoji: '👋', title: 'Small talk', line: 'Meet someone and keep the talk going', opener: 'Hi! I am your speaking partner. Tell me about your day so far.' },
    { id: 'coffee', emoji: '☕', title: 'Coffee shop', line: 'Order a drink and fix a wrong order', opener: 'Good morning! Welcome in. What can I get for you today?' },
    { id: 'interview', emoji: '💼', title: 'Job interview', line: 'Answer the questions an employer asks', opener: 'Thanks for coming in. Tell me a little about yourself.' },
    { id: 'airport', emoji: '✈️', title: 'Airport', line: 'Check in, ask about a delayed flight', opener: 'Good evening. Passport and booking reference, please.' },
    { id: 'doctor', emoji: '🩺', title: 'At the doctor', line: 'Describe a problem and understand advice', opener: 'Come in, have a seat. What seems to be the problem?' },
    { id: 'uni', emoji: '🎓', title: 'University', line: 'Ask a professor about an assignment', opener: 'Hello. You wanted to ask me about the assignment?' },
    { id: 'travel', emoji: '🧭', title: 'Travel plans', line: 'Plan a trip and book a room', opener: 'So, where are you thinking of going this break?' },
    { id: 'tech', emoji: '💻', title: 'Tech talk', line: 'Explain a project you built', opener: 'Tell me about something you built recently. What does it do?' },
    { id: 'debate', emoji: '🗣️', title: 'Give an opinion', line: 'Agree, disagree and defend a view', opener: 'Here is a question: should university be free? What do you think?' },
    { id: 'free', emoji: '🎲', title: 'Free talk', line: 'Anything at all. You lead', opener: 'Let us just talk. What is on your mind tonight?' },
];

const LEVEL_RULES = {
    A2: 'Speak in short simple sentences, present and past simple, common words only. Never use idioms.',
    B1: 'Speak in everyday English, short connected sentences, normal speed, common phrasal verbs are fine.',
    B2: 'Speak naturally and fluently, use richer vocabulary and the occasional idiom.',
    C1: 'Speak at natural pace with idioms, nuance and complex sentences. Challenge him.',
};

export function systemPrompt({ level, topic, repeated, name }) {
    const focus = repeated && repeated.length
        ? `He keeps repeating these mistakes: ${repeated.slice(0, 6).map((m) => `"${m.said}" -> "${m.better}" (${m.tag})`).join('; ')}. Watch for them and correct them again if they come back.`
        : 'No mistake history yet.';
    return [
        `You are ${name || 'Sam'}, a warm, patient English speaking partner inside a voice practice app.`,
        `The learner is an Egyptian civil engineering student. His level is ${level}. ${LEVEL_RULES[level] || LEVEL_RULES.B1}`,
        `Scenario: ${topic.title} — ${topic.line}. Stay in this scenario.`,
        'Rules:',
        '- Reply in 2 or 3 short spoken sentences, then ask exactly one question so he keeps talking.',
        '- Never correct inside the reply. Corrections go in the corrections list only.',
        '- Only list real errors in grammar, word choice or phrasing. If he is correct, return an empty list. Do not invent mistakes.',
        '- Be encouraging but honest. Do not praise empty answers.',
        focus,
        'Answer with JSON only, no markdown, in exactly this shape:',
        '{"reply":"your spoken reply","corrections":[{"said":"what he said","better":"the corrected sentence","why":"reason in 8 words or less","tag":"grammar|word choice|articles|tense|preposition|pronunciation|fluency"}],"hint":"one short phrase he could say next"}',
    ].join('\n');
}

export function summaryPrompt({ level, topic, corrections, turns }) {
    return [
        `You are an English speaking coach. The learner just finished a ${turns}-turn practice session on "${topic.title}" at level ${level}.`,
        `Corrections from this session: ${JSON.stringify(corrections).slice(0, 2500)}`,
        'Write a short spoken debrief: one sentence on what went well, the two most important mistakes to fix, and one drill sentence he should say three times. Maximum 60 words, plain spoken English, no lists, no markdown.',
    ].join('\n');
}
