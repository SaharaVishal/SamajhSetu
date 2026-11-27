# SamajhSetu

**A bridge of understanding: learn from a classmate, in the language you think in.**

A multi-agent voice copilot for engineering classrooms in India. Students record one-minute spoken explanations in Hindi, Punjabi, English or Hinglish. The teacher approves the good ones by voice. When another student is stuck, an AI agent answers from a classmate's approved explanation, logs the doubt, and books a slot with the teacher if the student is still stuck.

Built for **BUILD 2036** (TiE Global Summit 2026, Indore), challenge: **Applied AI & Agentic Intelligence**.

## The three agents

| Agent | Who talks to it | What it does | Tools it calls |
|---|---|---|---|
| **Saathi** | Student | Finds the best classmate explanation for this student's language and level, answers follow-ups, asks "Samajh aaya?", and proposes a teacher slot when the student is still stuck | `search_explanations`, `log_doubt`, `propose_help_slot`, `book_help_slot` (only after the student says "haan") |
| **Mentor Mitra** | Teacher | Turns spoken instructions into assignments, records approvals and rejections, gives a spoken weekly summary | `create_assignment`, `review_clip`, `get_doubt_summary` |
| **Clip Reviewer** | (runs on every new recording) | Checks the explanation for conceptual mistakes, gaps or off-topic content before the teacher hears it | `screen_clip` |

All three agents write to one **action log**, shown to the teacher as *Agent activity* (agent, tool, what changed, latency, and whether Gemini or a built-in rule made the call).

**Human in the loop:** the AI never approves a recording (only the teacher does), and an agent only *proposes* a booking: it reads the slot back and books it only after the student confirms.

## Get the code

```bash
git clone https://github.com/SaharaVishal/SamajhSetu.git
cd SamajhSetu
```

## Run it (one command)

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

- No API key needed. Without a key, the agents call the same tools through built-in rules (**demo mode**), and the app says so on screen.
- Without Docker: `node server.js` (Node 18 or newer, no `npm install` needed).
- Tests: `npm test` (includes a test of the Gemini tool-calling loop against a fake server).

Speech recognition needs a secure page: `localhost` works, and any hosted version must use `https`.

### Live AI with Gemini (recommended)

```bash
GEMINI_API_KEY=... docker compose up --build
```

With a Gemini key, **Saathi runs a real tool-calling loop**: Gemini decides when to search classmates' explanations, how to label the doubt in the log, and when to propose a teacher slot. Clip Reviewer and follow-up answers also use Gemini. The app calls Gemini through its OpenAI-compatible endpoint; set `AI_MODEL` to choose the model (default `gemini-3.8-flash`). If the AI call fails or is slow, the app falls back to built-in rules automatically.

Other providers: `ANTHROPIC_API_KEY` (AI checks and answers; actions use built-in rules), or any OpenAI-compatible service with `OPENAI_API_KEY` and `OPENAI_BASE_URL` (full tool calling).

## Try this (3 minutes)

Pick a user on the first screen. The demo class is preloaded.

**As the teacher (Dr. Vishal Gupta), talking to Mentor Mitra:**
1. *"Aaj recursion padhaya, sab kal tak ek minute mein record karo"* → it reads back topic, due date and length, and asks *"Sabko bhej doon?"*. Say *"haan"*.
2. *"Aman wala approve karo"* → Aman and Amar both have a recording waiting, so it asks *"Aapne Aman bola ya Amar bola?"* instead of guessing.
3. *"Priya wala reject, base case galat hai"* → Priya's recording was flagged by Clip Reviewer (*Possible mistake: base case*); she gets the comment.
4. *"Is hafte kya mushkil laga?"* → spoken summary: where the class is stuck, how many doubts classmates' explanations solved, and how many help slots are booked.
5. Scroll down: **Help slots booked by Saathi** and **Agent activity**.

**As a student (try Amar or Rohit), talking to Saathi:**
1. *"Mujhe recursion samajh nahi aaya"* → explanations from classmates, your language first. Say *"haan"* to listen.
2. Ask a follow-up: *"Base case kyun zaroori hai?"* → answer, with the classmate whose clip it is based on, then *"Samajh aaya?"*
3. Say *"nahi"* → Saathi proposes the next free office-hour slot: *"Dr. Vishal Gupta ke saath kal 4 PM ka slot khaali hai... Book kar doon?"*. Say *"haan"* and it is booked.
4. Or at any time: *"Abhi bhi samajh nahi aaya, sir se baat karni hai"*.
5. Under **To record**, record your own explanation. When you stop, say *"submit"* or *"dobara"*.

Seeded explanations have no audio file, so the app reads their transcript aloud (marked *sample voice*). New recordings play the student's real voice.

## How it works

```
Phone browser (PWA)                 Node.js server                         Gemini API
 speech-to-text hi-IN/pa-IN/en-IN    /api/parse   Hinglish command parser
 speech synthesis                    lib/agents.js                         (OpenAI-compatible,
 MediaRecorder                         Saathi ── tool-calling loop ──►  function calling)
                                       Mentor Mitra
                                       Clip Reviewer ── screen_clip ─────►
                                     action log, doubt log, bookings
                                     data/db.json + data/audio/
```

| Step | What's used | Needs a key? |
|---|---|---|
| Speech to text (Hindi, Punjabi, English, mixed) | Browser speech recognition (`hi-IN`, `pa-IN`, `en-IN`) | No |
| Hindi/Gurmukhi output → Roman Hinglish | `lib/translit.js` | No |
| Understanding teacher and student commands | Rule-based Hinglish parser, `lib/brain.js` | No |
| Agent decisions (which tool to call) | Gemini function calling, or built-in rules | Optional |
| Checking explanations, answering follow-ups | Gemini, or built-in checks and answers | Optional |
| Speaking back | Browser speech synthesis | No |
| Recording | Browser `MediaRecorder` | No |

## When things go wrong

| Problem | What the app does |
|---|---|
| Noisy hostel or corridor | Live warning while recording; if it's mostly noise: *"Thoda shor hai, shaant jagah se dobara bolo"* |
| Silence or under 10 seconds | *"Kuch sunai nahi diya… phir se try karo"*, nothing is saved |
| Accents and technical words | Matches spellings like *rikarsan*, *stak*, *रिकर्शन*; always shows what it heard |
| Similar names (Aman/Amar) | Asks which one before acting |
| Voice fails twice in a row | Shows a typing box |
| Slot taken between proposal and "haan" | Books the next free slot; never double-books; no duplicate booking for the same topic |
| No teacher slot free this week | Says so and suggests meeting after class |
| No AI key, or AI down | Same tools, called by built-in rules |

## API (main endpoints)

| Endpoint | Agent | What it does |
|---|---|---|
| `POST /api/learn` | Saathi | Search approved explanations, log the doubt; or propose a slot for "sir se baat karni hai" |
| `POST /api/followup` | Saathi | Tool-calling loop: answer + log, or proposal |
| `POST /api/doubts/:id/resolve` | Saathi | "Samajh aaya?" answer; proposes a slot if not |
| `POST /api/actions/confirm` | Saathi | Books a proposed slot after the student's "haan" |
| `POST /api/assignments` | Mentor Mitra | Creates an assignment (after the teacher's "haan") |
| `POST /api/recordings/:id/review` | Mentor Mitra | Teacher's approve or reject |
| `GET /api/insights` | Mentor Mitra | Weekly summary |
| `POST /api/recordings` | Clip Reviewer | Saves and screens a new recording |

## Rules built in

- Only teacher-approved recordings are visible to other students, only within the same class.
- Students give consent before their first recording.
- The AI only flags recordings; it never approves or rejects.
- Agents propose bookings; a booking is made only after the student confirms.

## Project layout

```
server.js          HTTP server and API (Node standard library only)
lib/agents.js      The three agents, their tools, the action log, and the Gemini tool-calling loop
lib/brain.js       Hinglish command parser, explanation checks, follow-up answers, ranking, insights
lib/llm.js         Gemini (default), Anthropic or OpenAI-compatible AI, with fallback
lib/translit.js    Devanagari / Gurmukhi → Roman script
lib/seed.js        Demo class, students, explanations, bookings and agent activity
public/voice.js    Speech recognition, speech synthesis, recording, noise detection
public/app.js      Teacher and student screens
tests/             Parser, checks, slot booking and agent tests
```

Data is saved in `data/` (a Docker volume). Use **Reset demo** at the bottom of any screen to restore the demo data.

## License

MIT
