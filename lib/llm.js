'use strict';
// Optional real AI. With no key, everything falls back to lib/brain.js (demo mode),
// so the app always starts and works. Default provider is Google Gemini (GEMINI_API_KEY), called through
// Gemini's OpenAI-compatible endpoint so the same code supports tool calling. Also supports Anthropic,
// or any other OpenAI-compatible API (OpenAI, Sarvam, a local model) via OPENAI_BASE_URL.

const brain = require('./brain');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
const GEMINI_MODEL = 'gemini-3.8-flash';
const keyG = () => process.env.GEMINI_API_KEY || '';
const keyA = () => process.env.ANTHROPIC_API_KEY || '';
const keyO = () => process.env.OPENAI_API_KEY || '';
const provider = () => (keyG() ? 'gemini' : keyA() ? 'anthropic' : keyO() ? 'openai-compatible' : null);
const enabled = () => !!provider();
// The agent tool-calling loop uses the OpenAI-compatible chat API (Gemini or any OpenAI-compatible service).
const canUseTools = () => provider() === 'gemini' || provider() === 'openai-compatible';
const oaBase = () => (keyG() ? GEMINI_BASE : (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1')).replace(/\/$/, '');
const oaKey = () => keyG() || keyO();
const oaModel = () => process.env.AI_MODEL || (keyG() ? GEMINI_MODEL : 'gpt-4o-mini');

async function oaFetch(body, ms = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(oaBase() + '/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + oaKey() },
      body: JSON.stringify({ model: oaModel(), ...body }),
    });
    if (!r.ok) throw new Error('AI HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// One step of a tool-calling conversation. Returns the assistant message (may contain tool_calls).
async function chatTools(messages, tools) {
  const j = await oaFetch({ messages, tools, tool_choice: 'auto', max_tokens: 600 });
  const m = j.choices?.[0]?.message;
  if (!m) throw new Error('empty AI reply');
  return { role: 'assistant', content: m.content || '', ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) };
}

const CHECK_SYS = `You check a short spoken explanation recorded by an Indian B.Tech student.
The transcript may be Hinglish, Hindi, Punjabi or English and may contain speech-recognition errors.
Ignore grammar, accent and language. Judge only whether the computer-science concept is right.
Reply with JSON only: {"verdict":"ok"|"mistake"|"gap"|"offtopic","note":"one short line in simple Hinglish, Roman script"}.
"mistake" = something stated is wrong. "gap" = a key idea is missing. "offtopic" = not about the topic.
Never approve or reject; a teacher decides. Your note only helps the teacher.`;

const followSys = topic => `You help a B.Tech student in India who just listened to a classmate explain ${topic}.
Answer their follow-up question in the same language mix they used (Hinglish, Hindi, Punjabi or English), in Roman script.
Use 2 to 4 short, simple sentences, like a friendly senior. Base the answer on the classmate's explanation and standard textbook facts about ${topic}.
If the question is not about ${topic}, or you are not sure, reply exactly: ${brain.UNSURE}`;

async function complete(system, user, maxTokens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    if (provider() === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': keyA(), 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error('AI HTTP ' + r.status);
      const j = await r.json();
      return (j.content || []).map(c => c.text || '').join('').trim();
    }
    const j = await oaFetch({ max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
    return (j.choices?.[0]?.message?.content || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

async function check(topic, transcript) {
  const local = brain.check(topic, transcript);
  if (!enabled() || local.verdict === 'short') return { ...local, by: 'demo' };
  try {
    const out = await complete(CHECK_SYS, `Topic: ${brain.topicName(topic)}\nTranscript: ${transcript}`, 200);
    const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    if (!['ok', 'mistake', 'gap', 'offtopic'].includes(j.verdict)) throw new Error('bad verdict');
    let note = j.verdict === 'ok' ? 'Looks correct' : String(j.note || '').slice(0, 200);
    if (j.verdict === 'mistake' && !/^possible/i.test(note)) note = 'Possible mistake: ' + note;
    return { verdict: j.verdict, note, by: 'ai' };
  } catch (e) {
    console.warn('AI check failed, using demo check:', e.message);
    return { ...local, by: 'demo' };
  }
}

async function followup(topic, explanation, question) {
  const local = brain.followup(topic, question);
  if (!enabled()) return { ...local, by: 'demo' };
  try {
    const answer = await complete(followSys(brain.topicName(topic)), `Classmate's explanation:\n${explanation}\n\nStudent's question:\n${question}`, 300);
    return { answer: answer || brain.UNSURE, label: local.label, by: 'ai' };
  } catch (e) {
    console.warn('AI answer failed, using demo answer:', e.message);
    return { ...local, by: 'demo' };
  }
}

module.exports = { enabled, provider, canUseTools, chatTools, check, followup };
