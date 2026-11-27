'use strict';
// The agent layer. Three agents share one set of tools and one action log:
//   Saathi        - the student's voice agent: finds a classmate's approved explanation, answers, logs the doubt,
//                   and proposes a teacher slot when the student is still stuck.
//   Mentor Mitra  - the teacher's voice agent: creates assignments, records approvals, summarises the week.
//   Clip Reviewer - screens every new recording (transcript check, mistake flags) before the teacher hears it.
//
// With a Gemini (or other OpenAI-compatible) key, Saathi runs a real tool-calling loop: the model decides which
// tools to call. Without a key, the same tools are called by built-in rules (demo mode), so the app always works.
// Anything that changes someone else's calendar (booking a slot) is only *proposed* by an agent. It is executed
// only after the student says "haan" to a spoken read-back.

const brain = require('./brain');
const llm = require('./llm');
const { toRoman } = require('./translit');

const AGENTS = {
  saathi: { name: 'Saathi', role: 'Student voice agent' },
  mentor_mitra: { name: 'Mentor Mitra', role: 'Teacher voice agent' },
  clip_reviewer: { name: 'Clip Reviewer', role: 'Screens new recordings' },
};

const IST = 330 * 60 * 1000; // India has no daylight saving, so a fixed offset is safe.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function slotLabel(iso, now = Date.now()) {
  const d = new Date(new Date(iso).getTime() + IST);
  const n = new Date(now + IST);
  const day0 = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  const day1 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const diff = Math.round((day1 - day0) / 86400000);
  const dayWord = diff === 0 ? 'aaj' : diff === 1 ? 'kal' : diff === 2 ? 'parso' : DAYS[d.getUTCDay()];
  let h = d.getUTCHours(); const m = d.getUTCMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${dayWord} ${h}${m ? ':' + String(m).padStart(2, '0') : ''} ${ampm}`;
}

// Next free office-hour slot for a teacher, at least one hour from now.
function nextFreeSlot(db, teacher, now = Date.now()) {
  const oh = teacher.officeHours || { days: [1, 2, 3, 4, 5], start: '16:00', end: '17:00', minutes: 15 };
  const [sh, sm] = oh.start.split(':').map(Number);
  const [eh, em] = oh.end.split(':').map(Number);
  const taken = new Set(db.bookings.filter(b => b.teacherId === teacher.id && b.status === 'booked').map(b => b.slotAt));
  const earliest = now + 60 * 60 * 1000;
  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const local = new Date(now + IST + dayOffset * 86400000);
    if (!oh.days.includes(local.getUTCDay())) continue;
    const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST;
    for (let t = base + (sh * 60 + sm) * 60000; t < base + (eh * 60 + em) * 60000; t += oh.minutes * 60000) {
      const iso = new Date(t).toISOString();
      if (t >= earliest && !taken.has(iso)) return iso;
    }
  }
  return null;
}

module.exports = function createAgents(store) {
  // store: { get db(), save(), newId(prefix) }
  const db = () => store.db;
  const users = () => Object.fromEntries(db().users.map(u => [u.id, u]));
  const short = (s, n = 90) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  function log(agent, tool, summary, ms, by, extra = {}) {
    const a = { id: store.newId('act'), agent, tool, summary: short(summary, 140), ms: Math.round(ms), by, at: new Date().toISOString(), ...extra };
    db().actions.unshift(a);
    db().actions.length = Math.min(db().actions.length, 300);
    return a;
  }
  // Run a tool, time it and log it.
  function run(agent, tool, by, fn, describe) {
    const t0 = Date.now();
    const out = fn();
    log(agent, tool, describe(out), Date.now() - t0, by);
    return out;
  }

  // ---------------- tools ----------------
  const TOOLS = {
    search_explanations({ studentId, topic }) {
      const me = users()[studentId] || { language: 'Hinglish', level: 'average' };
      const list = brain.rank(db(), me, topic);
      return {
        topic, found: list.length,
        explanations: list.slice(0, 3).map(r => ({ recordingId: r.id, author: r.authorName, language: r.language, transcript: r.transcript })),
      };
    },
    log_doubt({ studentId, topic, text, label }) {
      const d = { id: store.newId('d'), studentId, topic, text: short(toRoman(String(text || '')), 300), label: label || 'other', resolved: null, at: new Date().toISOString() };
      db().doubts.push(d);
      return { doubtId: d.id };
    },
    propose_help_slot({ studentId, topic, reason }) {
      const teacher = db().users.find(u => u.role === 'teacher');
      const slotAt = nextFreeSlot(db(), teacher);
      if (!slotAt) return { ok: false, say: 'Is hafte sir ka koi slot khaali nahi hai. Class ke baad seedha mil lo.' };
      const label = slotLabel(slotAt);
      return {
        ok: true,
        proposal: { type: 'help_slot', studentId, teacherId: teacher.id, teacherName: teacher.name, topic, topicName: brain.topicName(topic), slotAt, slotLabel: label, reason: short(reason || '', 160) },
        say: `${teacher.name} ke saath ${label} ka slot khaali hai, topic ${brain.topicName(topic)}. Book kar doon?`,
      };
    },
  };

  const TOOL_SCHEMAS = [
    { type: 'function', function: { name: 'search_explanations', description: "Find classmates' teacher-approved spoken explanations for a topic, best match for this student first.", parameters: { type: 'object', properties: { topic: { type: 'string', enum: Object.keys(brain.TOPICS) } }, required: ['topic'] } } },
    { type: 'function', function: { name: 'log_doubt', description: "Record the student's doubt in the class doubt log so the teacher can see where the class is stuck. Call exactly once per question.", parameters: { type: 'object', properties: { topic: { type: 'string', enum: Object.keys(brain.TOPICS) }, label: { type: 'string', description: 'Short sub-topic, e.g. "base case", "push aur pop"' } }, required: ['topic', 'label'] } } },
    { type: 'function', function: { name: 'propose_help_slot', description: "Propose a one-to-one slot with the teacher. Use only when the student says they still don't understand, or asks to meet the teacher. This does NOT book anything; the student must confirm.", parameters: { type: 'object', properties: { topic: { type: 'string', enum: Object.keys(brain.TOPICS) }, reason: { type: 'string' } }, required: ['topic', 'reason'] } } },
  ];

  const SYS = (student, topic, rec) => `You are "Saathi", a voice agent for B.Tech students in India.
The student (${student.name}) speaks ${student.language}. Reply in the same language mix they used, in Roman script, in 2 to 4 short spoken sentences, like a friendly senior.
Current topic: ${brain.topicName(topic)}. The student just listened to ${rec ? rec.authorName || 'a classmate' : 'a classmate'}'s explanation.
Rules:
- Ground your answer in classmates' approved explanations: call search_explanations, and mention whose explanation you used by first name.
- Always call log_doubt once with a short label for what the doubt is about.
- If the student says they still don't understand, or wants to talk to the teacher, call propose_help_slot and then just tell them the proposed slot and ask if you should book it. Never claim it is booked.
- If you are not sure, or the question is not about ${brain.topicName(topic)}, say exactly: ${brain.UNSURE}`;

  // ---------------- Saathi ----------------
  async function saathiAgent({ student, recording, question }) {
    const t0 = Date.now();
    const topic = recording.topic;
    const authorName = (users()[recording.studentId] || {}).name;
    const rec = { ...recording, authorName };

    if (llm.canUseTools()) {
      try {
        const messages = [
          { role: 'system', content: SYS(student, topic, rec) },
          { role: 'user', content: `Explanation they just heard (${authorName}):\n${recording.transcript}\n\nStudent says: ${question}` },
        ];
        let proposal = null, doubtId = null, label = 'other';
        for (let step = 0; step < 4; step++) {
          const msg = await llm.chatTools(messages, TOOL_SCHEMAS);
          messages.push(msg);
          if (!msg.tool_calls || !msg.tool_calls.length) {
            if (!doubtId) doubtId = TOOLS.log_doubt({ studentId: student.id, topic, text: question, label }).doubtId;
            store.save();
            return { answer: (msg.content || brain.UNSURE).trim(), by: 'ai', label, doubtId, proposal, source: authorName, ms: Date.now() - t0 };
          }
          for (const call of msg.tool_calls) {
            let args = {};
            try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* keep empty */ }
            const name = call.function.name;
            const t1 = Date.now();
            let result;
            if (name === 'search_explanations') result = TOOLS.search_explanations({ studentId: student.id, topic: args.topic || topic });
            else if (name === 'log_doubt') { label = String(args.label || label).slice(0, 40); result = TOOLS.log_doubt({ studentId: student.id, topic: args.topic || topic, text: question, label }); doubtId = result.doubtId; }
            else if (name === 'propose_help_slot') { result = TOOLS.propose_help_slot({ studentId: student.id, topic: args.topic || topic, reason: args.reason || question }); proposal = result.proposal || null; }
            else result = { error: 'unknown tool' };
            log('saathi', name, describe(name, result, args), Date.now() - t1, 'ai');
            messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 4000) });
          }
        }
        store.save();
        return { answer: proposal ? TOOLS.propose_help_slot({ studentId: student.id, topic }).say : brain.UNSURE, by: 'ai', label, doubtId, proposal, ms: Date.now() - t0 };
      } catch (e) {
        console.warn('Saathi AI loop failed, using built-in rules:', e.message);
      }
    }

    // Built-in rules: the same tools, chosen by rules instead of the model.
    if (brain.isEscalate(question)) {
      const d = run('saathi', 'log_doubt', 'demo', () => TOOLS.log_doubt({ studentId: student.id, topic, text: question, label: 'still stuck' }), r => `${student.name} · ${brain.topicName(topic)} · still stuck`);
      const p = run('saathi', 'propose_help_slot', 'demo', () => TOOLS.propose_help_slot({ studentId: student.id, topic, reason: question }), r => r.ok ? `Proposed ${r.proposal.slotLabel} with ${r.proposal.teacherName} (awaiting confirmation)` : 'No free slot');
      store.save();
      return { answer: p.say, by: 'demo', label: 'still stuck', doubtId: d.doubtId, proposal: p.proposal || null, ms: Date.now() - t0 };
    }
    run('saathi', 'search_explanations', 'demo', () => TOOLS.search_explanations({ studentId: student.id, topic }), r => `${brain.topicName(topic)}: ${r.found} approved explanation${r.found === 1 ? '' : 's'}`);
    const local = await llm.followup(topic, recording.transcript, question); // uses a plain AI answer if a non-tool key is set
    const d = run('saathi', 'log_doubt', local.by, () => TOOLS.log_doubt({ studentId: student.id, topic, text: question, label: local.label }), () => `${student.name} · ${brain.topicName(topic)} · ${local.label}`);
    store.save();
    return { answer: local.answer, by: local.by, label: local.label, doubtId: d.doubtId, proposal: null, source: authorName, ms: Date.now() - t0 };
  }

  function describe(name, r, args) {
    if (name === 'search_explanations') return `${brain.topicName(r.topic)}: ${r.found} approved explanation${r.found === 1 ? '' : 's'}`;
    if (name === 'log_doubt') return `Logged doubt · ${args.label || ''}`;
    if (name === 'propose_help_slot') return r.ok ? `Proposed ${r.proposal.slotLabel} with ${r.proposal.teacherName} (awaiting confirmation)` : 'No free slot';
    return name;
  }

  // Student answers "Samajh aaya?"
  function resolveDoubt({ doubtId, studentId, resolved }) {
    const d = db().doubts.find(x => x.id === doubtId && x.studentId === studentId);
    if (!d) return { error: 'Doubt not found' };
    d.resolved = !!resolved;
    log('saathi', 'log_doubt', `${(users()[studentId] || {}).name} · ${brain.topicName(d.topic)} · marked ${resolved ? 'resolved' : 'still stuck'}`, 1, 'demo');
    let out = { ok: true };
    if (!resolved) {
      const p = run('saathi', 'propose_help_slot', 'demo', () => TOOLS.propose_help_slot({ studentId, topic: d.topic, reason: d.text }), r => r.ok ? `Proposed ${r.proposal.slotLabel} with ${r.proposal.teacherName} (awaiting confirmation)` : 'No free slot');
      out = { ok: true, proposal: p.proposal || null, say: p.say };
    }
    store.save();
    return out;
  }

  // Executes a proposal after the student confirms the spoken read-back.
  function confirm(proposal) {
    if (!proposal || proposal.type !== 'help_slot') return { error: 'Unknown proposal' };
    const student = users()[proposal.studentId];
    const teacher = users()[proposal.teacherId];
    if (!student || !teacher) return { error: 'Unknown user' };
    // Re-check the slot: someone else may have taken it since it was proposed.
    let slotAt = proposal.slotAt;
    if (db().bookings.some(b => b.teacherId === teacher.id && b.slotAt === slotAt && b.status === 'booked')) slotAt = nextFreeSlot(db(), teacher);
    if (!slotAt) return { error: 'No free slot' };
    const dup = db().bookings.find(b => b.studentId === student.id && b.topic === proposal.topic && b.status === 'booked' && new Date(b.slotAt) > new Date());
    if (dup) return { ok: true, booking: dup, say: `Aapka ${brain.topicName(dup.topic)} ka slot pehle se ${slotLabel(dup.slotAt)} book hai.` };
    const t0 = Date.now();
    const b = { id: store.newId('b'), studentId: student.id, teacherId: teacher.id, topic: proposal.topic, slotAt, reason: proposal.reason || '', status: 'booked', createdAt: new Date().toISOString() };
    db().bookings.push(b);
    log('saathi', 'book_help_slot', `${student.name} → ${teacher.name}, ${slotLabel(slotAt)} · ${brain.topicName(b.topic)} (confirmed by student)`, Date.now() - t0, 'demo');
    store.save();
    return { ok: true, booking: b, say: `Book ho gaya. ${slotLabel(slotAt)}, ${teacher.name} ke saath, ${brain.topicName(b.topic)} pe. Sir ko bhi bata diya hai.` };
  }

  return { AGENTS, TOOLS, log, run, saathiAgent, resolveDoubt, confirm, nextFreeSlot: (t, now) => nextFreeSlot(db(), t, now), slotLabel };
};

module.exports.AGENTS = AGENTS;
module.exports.slotLabel = slotLabel;
module.exports.nextFreeSlot = nextFreeSlot;
