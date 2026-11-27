'use strict';
// Demo data so every screen has something real-looking on first start.
// Transcripts are written the way B.Tech students in Punjab and Haryana actually talk.
// Seeded recordings have no audio file; the app reads them aloud with the browser's voice.

const DAY = 24 * 60 * 60 * 1000;

module.exports = function seed(now = Date.now()) {
  const at = days => new Date(now + days * DAY).toISOString();
  const due = days => { const d = new Date(now + days * DAY); d.setHours(23, 59, 0, 0); return d.toISOString(); };

  const users = [
    { id: 't1', role: 'teacher', name: 'Dr. Vishal Gupta', language: 'Hinglish', officeHours: { days: [1, 2, 3, 4, 5], start: '16:00', end: '17:00', minutes: 15 } },
    { id: 's1', role: 'student', name: 'Aman', language: 'Hinglish', level: 'average' },
    { id: 's2', role: 'student', name: 'Amar', language: 'Punjabi-Hindi', level: 'beginner' },
    { id: 's3', role: 'student', name: 'Priya', language: 'Hinglish', level: 'strong' },
    { id: 's4', role: 'student', name: 'Gurpreet', language: 'Punjabi', level: 'average' },
    { id: 's5', role: 'student', name: 'Simran', language: 'Punjabi-Hindi', level: 'strong' },
    { id: 's6', role: 'student', name: 'Rohit', language: 'Hindi', level: 'beginner' },
    { id: 's7', role: 'student', name: 'Neha', language: 'English', level: 'strong' },
    { id: 's8', role: 'student', name: 'Harjot', language: 'Punjabi-Hindi', level: 'average' },
  ];
  for (const u of users) if (u.role === 'student') u.consentAt = at(-10);
  const lang = id => users.find(u => u.id === id).language;

  const rec = (id, studentId, topic, daysAgo, status, transcript, listens, aiCheck, extra = {}) => ({
    id, studentId, topic, language: lang(studentId), transcript, audio: null, durationSec: 40 + (transcript.length % 20),
    status, aiCheck: { ...aiCheck, by: 'demo' }, createdAt: at(-daysAgo), listens, teacherComment: '', ...extra,
  });
  const OK = { verdict: 'ok', note: 'Looks correct' };

  const recordings = [
    rec('r1', 's1', 'recursion', 0.9, 'approved',
      'Recursion matlab ek function jo apne aap ko call karta hai. Jaise factorial of 5 nikalna hai, toh 5 into factorial of 4, phir 4 into factorial of 3, aise chalta rehta hai. Par ek jagah rukna padega, usko base case bolte hain, jaise factorial of 1 equal to 1. Agar base case nahi diya toh function chalta hi rahega aur stack overflow ho jayega.',
      ['s2', 's4', 's6', 's8', 's3'], OK),
    rec('r2', 's5', 'recursion', 0.8, 'approved',
      'Dekho ji, recursion ch function khud nu hi call karda hai. Jive sidhiyan utarde ho, har step te ik sidhi ghat jaandi hai, te jadon zameen aa gayi, ohi base case hai, othe ruk jaana. Har call apna kaam stack te rakhdi hai, te wapsi te answer jud jaanda hai.',
      ['s2', 's4', 's8'], OK),
    rec('r3', 's7', 'recursion', 0.7, 'approved',
      'Recursion is when a function solves a problem by calling itself on a smaller version of the same problem. Every recursive function needs a base case, the smallest input where we return the answer directly, otherwise the calls never stop and we get a stack overflow.',
      ['s3'], OK),
    rec('r4', 's6', 'stack', 4, 'approved',
      'Stack ek aisa data structure hai jismein jo cheez sabse last mein daali, woh sabse pehle nikalti hai. Isko LIFO kehte hain, last in first out. Jaise shaadi mein plates ka dher, upar wali plate pehle uthate hain. Daalne ko push aur nikalne ko pop kehte hain.',
      ['s1', 's2', 's4', 's8'], OK),
    rec('r5', 's4', 'stack', 4, 'approved',
      'Stack ik dher wargi cheez hai, jo sab ton baad ch rakhi, ohi sab ton pehlan nikaldi hai. Push naal upar rakhde haan te pop naal upar ton chukde haan. Top hamesha upar wali cheez dasda hai.',
      ['s2', 's5'], OK),
    rec('r6', 's8', 'queue', 2.5, 'approved',
      'Queue bilkul bank di line wargi hai. Jo pehle aaya, ohi pehle jayega, first in first out. Pichhon enqueue hunda hai te agge ton dequeue.',
      ['s2', 's4'], OK),
    rec('r7', 's3', 'queue', 2.4, 'approved',
      'Queue mein jo element pehle aata hai woh pehle bahar jaata hai, FIFO. Railway ticket ki line socho. Rear se insert karte hain aur front se delete. Circular queue mein jagah waste nahi hoti.',
      ['s1', 's6', 's7'], OK),
    rec('r8', 's5', 'linked-list', 1.5, 'approved',
      'Linked list vich har node de do hisse hunde ne, ik data te ik agle node da address. Array wangu saare elements ik jagah nahi hunde, memory ch kithe vi ho sakde ne, pointer naal jude rehnde ne.',
      ['s2', 's8'], OK),
    rec('r9', 's1', 'linked-list', 1.4, 'approved',
      'Linked list ko train ki tarah socho. Har dabba ek node hai, usmein saamaan yaani data hai aur aage wale dabbe se joint hai, woh joint pointer hai. Last node ka pointer null hota hai.',
      ['s6', 's3', 's4'], OK),

    // Waiting for the teacher: one with a planted base case mistake, and the Aman/Amar pair.
    rec('r10', 's3', 'recursion', 0.3, 'pending',
      'Recursion mein function apne aap ko call karta hai, aur base case ki koi zaroorat nahi hoti, function khud hi ruk jaata hai jab answer mil jaata hai.',
      [], { verdict: 'mistake', note: 'Possible mistake: base case galat bataya hai. Base case ke bina recursion kabhi nahi rukta.' }),
    rec('r11', 's2', 'recursion', 0.25, 'pending',
      'Recursion vich function apne aap nu call karda hai, par chhote problem te. Base case zaroori hai, nahi taan eh kade khatam nahi hunda te stack overflow aa jaanda hai.',
      [], OK),
    rec('r12', 's1', 'queue', 0.2, 'pending',
      'Queue ek line hai jahan pehle aane wala pehle jaata hai, FIFO. Element rear se enqueue hota hai aur front se dequeue. Jaise mess mein khaane ki line.',
      [], OK),
  ];

  const assignments = [
    { id: 'a4', topic: 'recursion', seconds: 60, createdAt: at(-1), dueAt: due(0), text: 'Aaj recursion padhaya, sab kal tak ek minute mein explain karke record karo.' },
    { id: 'a3', topic: 'linked-list', seconds: 60, createdAt: at(-2), dueAt: due(-1), text: 'Linked list ka ek minute ka explanation record karo.' },
    { id: 'a2', topic: 'queue', seconds: 60, createdAt: at(-3), dueAt: due(-2), text: 'Queue samjhao, ek minute.' },
    { id: 'a1', topic: 'stack', seconds: 60, createdAt: at(-5), dueAt: due(-4), text: 'Stack record karo, ek minute.' },
  ];

  let dn = 0;
  const d = (studentId, topic, daysAgo, text, label, resolved = null) => ({ id: 'd' + (++dn), studentId, topic, text, label, resolved, at: at(-daysAgo) });
  const doubts = [
    d('s2', 'recursion', 0.6, 'mujhe recursion samajh nahi aaya', 'stuck'),
    d('s2', 'recursion', 0.6, 'base case kyun zaroori hai', 'base case', true),
    d('s4', 'recursion', 0.5, 'base case kithe rukda hai', 'base case', true),
    d('s6', 'recursion', 0.5, 'recursion samajh nahi aaya', 'stuck'),
    d('s6', 'recursion', 0.5, 'base case na ho toh kya hoga', 'base case', false),
    d('s8', 'recursion', 0.4, 'stack overflow kyun aata hai', 'stack overflow', true),
    d('s1', 'recursion', 0.4, 'base case kaise likhte hain', 'base case', true),
    d('s5', 'recursion', 0.3, 'recursion te loop vich ki farak hai', 'recursion vs loop', true),
    d('s3', 'recursion', 0.3, 'calls wapas kaise return hoti hain', 'call stack', true),
    d('s2', 'linked-list', 1.2, 'last node da pointer kithe jaanda hai', 'pointer aur null', true),
    d('s6', 'linked-list', 1.1, 'null kya hota hai', 'pointer aur null', true),
    d('s8', 'linked-list', 1.0, 'array aur linked list mein farak', 'linked list vs array', false),
    d('s2', 'stack', 3.5, 'push pop samjhao', 'push aur pop', true),
    d('s4', 'queue', 2.0, 'circular queue kya hai', 'circular queue', true),
  ];

  // One booking already made by Saathi: Rohit was still stuck on base case.
  const nextWeekday4pm = () => {
    const IST = 330 * 60000; let t = now + IST + DAY;
    for (;;) { const x = new Date(t); if (x.getUTCDay() !== 0 && x.getUTCDay() !== 6) return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), 16, 0) - IST).toISOString(); t += DAY; }
  };
  const bookings = [
    { id: 'b1', studentId: 's6', teacherId: 't1', topic: 'recursion', slotAt: nextWeekday4pm(), reason: 'base case na ho toh kya hoga', status: 'booked', createdAt: at(-0.5) },
  ];

  // Recent agent activity, so the teacher's activity log is not empty on first start.
  let an = 0;
  const act = (minsAgo, agent, tool, summary, ms, by = 'demo') => ({ id: 'act' + (++an), agent, tool, summary, ms, by, at: new Date(now - minsAgo * 60000).toISOString() });
  const actions = [
    act(18, 'saathi', 'log_doubt', 'Aman · Recursion · base case', 2),
    act(19, 'saathi', 'search_explanations', 'Recursion: 3 approved explanations', 3),
    act(36, 'clip_reviewer', 'screen_clip', 'Aman · Queue · Looks correct', 6),
    act(42, 'clip_reviewer', 'screen_clip', 'Amar · Recursion · Looks correct', 5),
    act(48, 'clip_reviewer', 'screen_clip', 'Priya · Recursion · Possible mistake: base case', 7),
    act(720, 'saathi', 'book_help_slot', 'Rohit → Dr. Vishal Gupta · Recursion (confirmed by student)', 4),
    act(721, 'saathi', 'propose_help_slot', 'Proposed slot with Dr. Vishal Gupta (awaiting confirmation)', 3),
    act(722, 'saathi', 'log_doubt', 'Rohit · Recursion · marked still stuck', 1),
    act(1440, 'mentor_mitra', 'create_assignment', 'Recursion · due today · 1 minute', 4),
  ];

  return {
    version: 2,
    class: { id: 'c1', name: 'B.Tech CSE 2nd Year, Data Structures' },
    topics: { recursion: { name: 'Recursion' }, stack: { name: 'Stack' }, queue: { name: 'Queue' }, 'linked-list': { name: 'Linked List' } },
    users, assignments, recordings, doubts, bookings, actions,
  };
};
