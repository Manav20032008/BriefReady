# BriefReady

**From Unclear Requirements to Successful Deliverables.**  
An AI-powered Freelancer–Client Project Management and Collaboration Platform that transforms vague client requests into verified structured briefs, editable milestone plans, task-calculated progress tracking, live responsive previews, and multilingual communication.

> **Core principle:** BriefReady never presents an assumption as a fact. A requirement is *Confirmed* only if it carries a verbatim quote from the client. Vague wording is *Unclear* (flagged with the exact words). Everything unsettled is *Missing* or listed under *Pending Decisions*.

Team NeuroForces: Manav Tejani (Technical Lead), Gopi Shekhda (AI/ML, QA and Docs Lead).

---

## End-to-End Platform Workflow (Phases 1–9)

1. **Registration & Role-Based Dashboards (Phase 1):** Separate **Freelancer Studio** and **Client Portal** views with preferred language selection and one-click demo accounts (`aarav@briefready.dev` / `sarah@acmeretail.com`, password `demo1234`).
2. **Project Request Submission (Phase 2):** Client submits natural-language requirements, deadline, optional budget, reference links, attachments, and preferred language. Requests stay in *New Requests* until the freelancer explicitly accepts them.
3. **AI Requirement Analyzer & Brief Generation (Phase 3):** Extracts Confirmed / Unclear / Missing requirements with verbatim evidence spans, computes an AI Clarity Score, generates prioritized clarification questions, updates from client answers, and synthesizes an **8-section Structured Project Brief** (*Project Overview, Objectives, Functional, Technical, UI/UX, Deliverables, Constraints, Pending Decisions*) requiring dual approval.
4. **Project Start & AI Milestone Planning (Phase 4):** Accepting & starting an approved brief notifies the client and generates editable Milestones and weighted Tasks.
5. **Weighted Progress Tracking (Phase 5):** Project completion percentage is strictly calculated from approved task statuses and weights (never manually entered), with timestamped progress snapshots.
6. **Live Project Preview (Phase 6):** Freelancers publish versioned staging previews (`v1`, `v2`, ...) with Desktop / Tablet / Mobile viewport switching, Previous vs. Latest comparison, section-tagged feedback, and client approval.
7. **Multilingual Communication (Phase 7):** Messages automatically translate between the client's and freelancer's preferred languages (e.g., English ↔ Hindi) while preserving original text, sender language, and timestamp.
8. **Scope Change Impact Detector & Brief Versioning (Phase 8):** Compares post-approval change requests against the latest brief to report Original vs. New Requirement, What Changed, Additional Work, and Timeline Impact, creating versioned briefs (`v2`, `v3`) upon approval.
9. **Final Deliverables & Completion (Phase 9):** Freelancer submits final handover links/packages; client approves to mark the project Completed.
10. **Quick Paste Analyzer & No-Signup Link:** Classic stateless `/analyze` paste mode and `/#/answer/...` client link remain available directly from the header.

## Architecture at a glance

```
Browser (React + Tailwind, drafts in localStorage)
        │  POST /analyze  {text}
        ▼
FastAPI (stateless, no database)
  1. sanitize + length checks + per-IP rate limit
  2. Gemini Flash, JSON-schema mode, temperature 0
  3. structural validation  →  verbatim-quote verification
  4. any violation: retry ONCE with the reasons fed back
  5. still invalid / timeout / rate-limited / no key  →  rule-based fallback
  6. merge with the deterministic 7-dimension audit + vague-term lexicon
  7. build ≤ 6 ranked questions
```

Details, diagrams and the API contract: [`docs/WORKFLOW_AND_ARCHITECTURE.md`](docs/WORKFLOW_AND_ARCHITECTURE.md).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS 3 |
| Backend | FastAPI, Pydantic v2, Uvicorn (Python 3.10+) |
| AI | Google Gemini Flash via REST, structured JSON output |
| Fallback | Python regex and keyword heuristics (stdlib only) |
| Storage | Browser `localStorage` only; no server-side database |
| Deploy | Vercel (UI) + Render (API) |

## Quick start

```bash
# terminal 1: API
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt && cp .env.example .env
uvicorn app.main:app --reload --port 8000

# terminal 2: UI
cd frontend && cp .env.example .env && npm install && npm run dev
```

Open <http://localhost:5173>. Full instructions, AI-mode setup, failure-injection tests and deployment: **[HOWTORUN.md](HOWTORUN.md)**.

## Project layout

```
briefready/
├── README.md  HOWTORUN.md  render.yaml  .env.example
├── docs/
│   ├── WORKFLOW_AND_ARCHITECTURE.md   product workflow, pipeline, API, privacy, roadmap
│   └── AI_DISCLOSURE.md               tool-usage disclosure template
├── backend/
│   ├── requirements.txt  requirements-dev.txt  pytest.ini
│   ├── app/
│   │   ├── main.py        FastAPI app, CORS, rate limit, headers
│   │   ├── pipeline.py    LLM → validate → verify → retry → fallback → merge
│   │   ├── llm.py         Gemini REST client (stdlib urllib)
│   │   ├── prompts.py     anti-inference system prompt, few-shots, response schema
│   │   ├── verifier.py    structural validation + verbatim-quote rules
│   │   ├── fallback.py    deterministic extractor + 7-dimension audit
│   │   ├── lexicon.py     vague terms, dimensions, feature/constraint patterns
│   │   ├── questions.py   ranking, de-duplication, cap at 6
│   │   ├── schemas.py     Pydantic request/response models
│   │   ├── ratelimit.py   per-IP sliding window
│   │   ├── textutil.py    sanitising, tolerant quote locator
│   │   └── config.py
│   ├── tests/             test_core.py (no deps), test_api.py (needs FastAPI)
│   └── eval/              gold_set.json + run_eval.py benchmark
└── frontend/
    ├── src/lib/           brief, chat, highlight, storage, api  (+ node tests)
    ├── src/components/    PasteWorkspace, OriginalPane, AuditPanel, BriefEditor,
    │                      QuestionsPanel, DraftsDrawer, Header, ui
    └── src/App.jsx
```

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/health` | status, version, whether AI is enabled |
| `POST` | `/analyze` | body `{ "text": "..." }`; 422 on bad length, 429 when rate-limited |

Response keys: `confirmed`, `unclear`, `missing`, `questions` (the locked contract) plus `dimensions` (the 7-point audit) and `meta` (`source`, `fallback_reason`, `retries`, `latency_ms`). Each confirmed/unclear item also carries `span`, the character offsets used for highlighting.

## Quality and evaluation

`python -m eval.run_eval` scores the analyzer on 18 annotated vague requests (including Hinglish, ultra-short, multi-line threads, a prompt-injection attempt and a fully specified brief). Targets from the plan: **missing-dimension recall ≥ 85%** and **0 false-confirmed claims**.

Offline analyzer, current starter set: missing-dimension recall 100%, false-confirmed 0, vague-term recall 95.5%, deliverable recall 100%. It deliberately over-flags (it prefers asking one question too many to assuming), so the report also prints an over-flag count.

> **Be careful with these numbers.** The 18 cases and their annotations are a *starter set* written alongside the code. Before you quote any figure in a report, replace or validate them with the real vague requests from your discovery interviews, then re-run the benchmark in `--mode ai` as well.

## Privacy and safety

- No accounts, no cookies, no analytics, **no database**. Drafts live in browser `localStorage` and can be deleted from the UI.
- The server never logs message content, only length, latency and source.
- Pasted text is rendered as plain text by React (no `dangerouslySetInnerHTML`), and sent to the model as delimited *data* with an explicit instruction to ignore embedded commands.
- The message is sent to the Gemini API over HTTPS; free-tier usage may be logged by Google (see `docs/AI_DISCLOSURE.md`). Users are told not to paste credentials or sensitive personal data.
- Every classification needs human review before anything is copied or sent.

## Known limitations

- Rule-based extraction is English-first; Hinglish support is partial (`thoda kam` is not recognised as vague, `15 din me` is not recognised as a deadline).
- The audit checks *whether* a dimension is addressed, not whether the answers are realistic (e.g. a $200 budget for a large scope is not challenged).
- One brief type: the same seven dimensions apply to every project (templates per project type are on the roadmap).
- The in-memory rate limiter is per-instance; use a shared limiter if you scale beyond one instance.

## Roadmap

Project-type templates (website / app / UI-UX / branding), tone control and multilingual questions, PDF/DOCX export, opt-in browser extension, and hosted-inbox delivery for client replies (the no-signup client answer link itself is implemented, see below).
