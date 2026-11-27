'use strict';
// Agent layer tests: built-in rules, slot booking with confirmation, and the AI tool-calling loop
// against a fake OpenAI-compatible server (the same API shape Gemini's OpenAI-compatible endpoint uses).
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const seed = require('../lib/seed');
const brain = require('../lib/brain');

let n = 0;
const makeStore = () => { const s = { db: seed(), save() {}, newId: p => `${p}_${++n}` }; return s; };
const fresh = () => {
  delete require.cache[require.resolve('../lib/agents')];
  delete require.cache[require.resolve('../lib/llm')];
  return require('../lib/agents');
};

test('escalation phrases are recognised', () => {
  assert.ok(brain.isEscalate('abhi bhi samajh nahi aaya'));
  assert.ok(brain.isEscalate('sir se baat karni hai'));
  assert.ok(!brain.isEscalate('base case kyun zaroori hai'));
  assert.strictEqual(brain.parse('student', 'phir bhi recursion samajh nahi aaya', { users: [], recordings: [] }).intent, 'escalate');
});

test('slot label is in Indian time', () => {
  const { slotLabel } = fresh();
  const now = Date.parse('2026-11-27T05:00:00Z'); // 10:30 IST, Friday
  assert.strictEqual(slotLabel('2026-11-27T10:30:00Z', now), 'aaj 4 PM');
  assert.strictEqual(slotLabel('2026-11-30T10:45:00Z', now), 'Monday 4:15 PM');
});

test('next free slot skips weekends and booked slots', () => {
  const { nextFreeSlot } = fresh();
  const db = seed(); db.bookings = [];
  const t = db.users.find(u => u.role === 'teacher');
  const sat = Date.parse('2026-11-28T05:00:00Z'); // Saturday morning IST
  assert.strictEqual(nextFreeSlot(db, t, sat), '2026-11-30T10:30:00.000Z');
  db.bookings.push({ teacherId: t.id, slotAt: '2026-11-30T10:30:00.000Z', status: 'booked' });
  assert.strictEqual(nextFreeSlot(db, t, sat), '2026-11-30T10:45:00.000Z');
});

test('demo mode: follow-up is answered, logged and resolved', async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const store = makeStore(); const agents = fresh()(store);
  const student = store.db.users.find(u => u.id === 's2');
  const rec = store.db.recordings.find(r => r.id === 'r1');
  const out = await agents.saathiAgent({ student, recording: rec, question: 'base case kyun zaroori hai' });
  assert.strictEqual(out.label, 'base case');
  assert.strictEqual(out.source, 'Aman');
  assert.ok(store.db.actions.some(a => a.tool === 'search_explanations'));
  const res = agents.resolveDoubt({ doubtId: out.doubtId, studentId: 's2', resolved: true });
  assert.ok(res.ok && !res.proposal);
  assert.strictEqual(store.db.doubts.find(d => d.id === out.doubtId).resolved, true);
});

test('still stuck: a slot is proposed, and booked only after confirmation', async () => {
  const store = makeStore(); const agents = fresh()(store);
  const before = store.db.bookings.length;
  const student = store.db.users.find(u => u.id === 's4');
  const out = await agents.saathiAgent({ student, recording: store.db.recordings.find(r => r.id === 'r1'), question: 'abhi bhi samajh nahi aaya' });
  assert.ok(out.proposal);
  assert.strictEqual(store.db.bookings.length, before, 'nothing is booked before the student confirms');
  const c = agents.confirm(out.proposal);
  assert.ok(c.ok);
  assert.strictEqual(store.db.bookings.length, before + 1);
  const again = agents.confirm(out.proposal);
  assert.strictEqual(store.db.bookings.length, before + 1, 'no duplicate booking');
  assert.match(again.say, /pehle se/);
});

test('AI mode: the model chooses tools (fake OpenAI-compatible server)', async () => {
  let call = 0; const seen = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
      const body = JSON.parse(b); seen.push(body); call++;
      const msg = call === 1
        ? { role: 'assistant', content: '', tool_calls: [
            { id: 'c1', type: 'function', function: { name: 'search_explanations', arguments: '{"topic":"recursion"}' } },
            { id: 'c2', type: 'function', function: { name: 'log_doubt', arguments: '{"topic":"recursion","label":"base case"}' } }] }
        : { role: 'assistant', content: 'Aman ne bataya ki base case pe recursion rukta hai. Uske bina stack overflow ho jaata hai.' };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: msg }] }));
    });
  });
  await new Promise(r => srv.listen(0, r));
  process.env.OPENAI_API_KEY = 'test'; process.env.OPENAI_BASE_URL = `http://127.0.0.1:${srv.address().port}`;
  try {
    const store = makeStore(); const agents = fresh()(store);
    const out = await agents.saathiAgent({ student: store.db.users.find(u => u.id === 's2'), recording: store.db.recordings.find(r => r.id === 'r1'), question: 'base case kyun chahiye' });
    assert.strictEqual(out.by, 'ai');
    assert.match(out.answer, /Aman/);
    assert.strictEqual(out.label, 'base case');
    assert.ok(seen[0].tools.some(t => t.function.name === 'propose_help_slot'));
    assert.strictEqual(seen[1].messages.filter(m => m.role === 'tool').length, 2, 'tool results are sent back to the model');
    assert.ok(store.db.actions.some(a => a.by === 'ai' && a.tool === 'log_doubt'));
  } finally {
    delete process.env.OPENAI_API_KEY; delete process.env.OPENAI_BASE_URL; srv.close();
  }
});
