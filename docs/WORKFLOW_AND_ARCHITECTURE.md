# BriefReady: product workflow and technical architecture

This document explains **what the product does at each step, how each step works internally, and why the stack was chosen**. It follows the Round 1 plans submitted by Team NeuroForces.

## 1. Product definition

**Problem.** Clients rarely write specifications. Freelancers fill the gaps with guesses to reply quickly, and the two sides form silent, conflicting assumptions: scope creep, unpaid rework, disputed payments.

**Scope of the product.** Only the *pre-quote clarification moment*: turn one raw message into a verifiable brief plus a short, polite list of questions. It is not a marketplace, an escrow, or a chat tool.

**Users.**

| Role | Account? | What they do |
|---|---|---|
| Freelancer (solo, student, small agency) | No account; drafts in `localStorage` | Pastes the message, reviews the audit, sends the questions, edits and copies the brief |
| Client | Never a user | Receives questions in their existing channel (WhatsApp, email, Fiverr) |

**Core principle.** *Never present an assumption as a fact.*

| Label | Meaning | Evidence rule |
|---|---|---|
| Confirmed | Concrete, checkable statement by the client | Must have an exact quote from the message, and the quote may not contain vague wording |
| Unclear | Subjective or elastic wording ("modern", "asap", "flexible") | Must quote the term |
| Missing | One of seven decisions the client never settled | No quote (absence is the finding) |

## 2. End-to-end workflow

```mermaid
sequenceDiagram
    actor F as Freelancer
    participant UI as React UI
    participant API as FastAPI /analyze
    participant G as Gemini Flash
    participant R as Rule engine
    F->>UI: Paste client message
    UI->>API: POST {text}
    API->>API: sanitize, length check, rate limit
    API->>G: system prompt + few-shots + message (JSON schema)
    alt valid and every quote verbatim
        G-->>API: JSON
    else invalid, or a quote is not verbatim
        API->>G: retry once with the exact violations
        G-->>API: JSON or failure
    end
    API->>R: always: 7-dimension audit + vague-term lexicon
    Note over API,R: if the LLM failed twice, timed out, was rate-limited or no key: R produces the whole result
    API-->>UI: confirmed, unclear, missing, questions, dimensions, meta
    UI-->>F: side-by-side audit, brief, questions
    F->>F: copy questions into WhatsApp / email
    F->>UI: edit brief after the client replies, copy as Markdown
```

| Step | What the freelancer sees | What happens underneath |
|---|---|---|
| 1. Paste | A large text box, example chips, a privacy hint, character counter (8 to 6,000 chars) | Nothing is sent yet |
| 2. Analyze | Original message on the left with underlined (confirmed) and wavy (unclear) highlights; tabs on the right | The pipeline in section 4 |
| 3. Draft | A form of 10 brief fields; unresolved ones are dashed red "To be confirmed" | `buildBrief()` copies only confirmed evidence into fields |
| 4. Questions | Up to 6 ranked questions, channel switch (WhatsApp / Email / Plain), copy button | `build_questions()` ranks by risk; `formatQuestions()` formats |
| 5. Edit and confirm | Edit any field; "Edited by you" tag; copy as Markdown or plain text | Debounced autosave to `localStorage` |

## 3. System architecture

```mermaid
flowchart LR
    subgraph Browser
      A[React + Tailwind] --> B[(localStorage drafts)]
    end
    A -- "HTTPS POST /analyze" --> C
    subgraph "Render: FastAPI (stateless)"
      C[Input checks + rate limit] --> D[Pipeline]
      D --> E[Gemini client]
      D --> F[Verifier]
      D --> G[Rule-based fallback + lexicon]
      D --> H[Question builder]
    end
    E -- HTTPS --> I[(Gemini API)]
```

### Technology choices

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Tailwind (Vite) | Components fit the side-by-side quote table, highlighter and inline editor; fast iteration |
| Backend | FastAPI (Python) | One stateless endpoint; prompt orchestration, Pydantic validation and the rule engine all in one language |
| AI | Gemini Flash, `responseSchema` JSON mode, `temperature: 0` | Low latency and cost; schema-enforced structure; deterministic-ish output |
| Fallback | Python regex + keyword heuristics | Works with no network or key; same evidence rules |
| Storage | Browser `localStorage` | Zero server-side retention of client messages |
| Deploy | Vercel (UI) + Render (API) | Free tiers, HTTPS, deploy-on-push |

The Gemini client uses plain REST through Python's standard library, so the only runtime dependencies are FastAPI, Uvicorn, Pydantic and python-dotenv.

## 4. The analysis pipeline

`backend/app/pipeline.py: analyze_text()`

1. **Sanitise and bound.** Strip control characters, enforce 8 to 6,000 characters (HTTP 422 otherwise).
2. **Choose engine.** No key, `FORCE_FALLBACK=true` → fallback immediately.
3. **Call Gemini** with the anti-inference system prompt, two few-shot examples, and the message wrapped in delimiters, with the response schema attached.
4. **Validate structure** (`verifier.validate_structure`): required arrays, enum values, non-empty strings.
5. **Verify evidence** (`verifier.verify_quotes`):
   - every `confirmed` and `unclear` quote must be found in the message (tolerant only of case, whitespace runs and curly vs straight apostrophes);
   - a `confirmed` quote may not contain a vague term;
   - an `unclear` quote must contain its own `term`;
   - quotes are replaced with the **exact substring** and a `span` is attached for highlighting.
6. **Retry once** if steps 4 or 5 fail, appending the specific violations to the prompt. Transport failures (timeout, 429, network, blocked) skip the retry and go straight to the fallback so the user is not kept waiting.
7. **Fallback** if the second attempt also fails.
8. **Merge** (AI path): vague terms are the union of the model's and the lexicon's; the seven-dimension audit is always the deterministic one (a dimension the audit found but the model calls unsettled is shown as *Check*); missing items are the union; every *high*-priority missing dimension is guaranteed a question.
9. **Questions**: ranked High → Medium → Low, one question per vague category, time/money vagueness folded into the deadline/budget question, capped at 6.
10. **Respond** with `meta.source`, `meta.fallback_reason`, retries and latency. Nothing about the message is logged.

### The seven dimensions

| id | Dimension | Counts as addressed when the message contains... | Default priority |
|---|---|---|---|
| `pages_screens` | Pages / screens | a number of pages/screens/sections, "one-page", or two or more named pages | High |
| `features` | Features | two or more distinct named features (login, payments, booking, admin...) | Medium |
| `content_source` | Content and asset ownership | who provides copy, photos, logo, assets | Medium |
| `deadline` | Deadline | a date, "within N weeks", "by Friday", "tomorrow" (**not** "asap") | High |
| `budget` | Budget | an amount or currency (**not** "flexible") | High |
| `revisions` | Revision rounds | "revisions", "N rounds", "unlimited changes" | Medium |
| `definition_of_done` | Definition of done | acceptance criteria, "done when", sign-off, KPI | Medium |

### Why the fallback is also the safety net

The deterministic audit runs on **every** request, even when the AI succeeds. So the checklist, the vague-term recall and the high-priority questions never depend on how well the model behaves on a given day.

## 5. API contract

`POST /analyze`

```json
{ "text": "Looking for a professional brand identity + site redesign, price flexible depending on scope" }
```

Abbreviated real response (offline engine):

```json
{
  "confirmed": [
    {
      "item": "Brand identity",
      "quote": "brand identity",
      "category": "deliverable",
      "span": [
        27,
        41
      ]
    },
    {
      "item": "Site redesign",
      "quote": "site redesign",
      "category": "deliverable",
      "span": [
        44,
        57
      ]
    }
  ],
  "unclear": [
    {
      "term": "professional",
      "quote": "professional",
      "issue": "Quality word with no acceptance criteria attached.",
      "span": [
        14,
        26
      ]
    },
    {
      "term": "flexible",
      "quote": "flexible",
      "issue": "No number given; the price expectation is open-ended.",
      "span": [
        65,
        73
      ]
    },
    {
      "term": "depending on scope",
      "quote": "depending on scope",
      "issue": "No number given; the price expectation is open-ended.",
      "span": [
        74,
        92
      ]
    }
  ],
  "missing": [
    {
      "item": "Pages / screens",
      "why_it_matters": "Page or screen count is the biggest driver of design and build effort.",
      "dimension": "pages_screens"
    },
    {
      "item": "Features / functionality",
      "why_it_matters": "Unlisted features (login, payments, admin, exports) are the usual source of scope creep.",
      "dimension": "features"
    }
  ],
  "questions": [
    {
      "question": "How many pages or screens do you need, and what should each one contain?",
      "priority": "high"
    },
    {
      "question": "What is the exact date you need this delivered or live, and is it flexible?",
      "priority": "high"
    },
    {
      "question": "What budget range do you have in mind for this project?",
      "priority": "high"
    }
  ],
  "dimensions": [
    {
      "id": "pages_screens",
      "label": "Pages / screens",
      "status": "missing",
      "evidence": null,
      "why_it_matters": "Page or screen count is the biggest driver of design and build effort."
    },
    {
      "id": "features",
      "label": "Features / functionality",
      "status": "missing",
      "evidence": null,
      "why_it_matters": "Unlisted features (login, payments, admin, exports) are the usual source of scope creep."
    }
  ],
  "meta": {
    "model": null,
    "retries": 0,
    "fallback_reason": "no_api_key",
    "warnings": [],
    "source": "fallback",
    "latency_ms": 0,
    "chars": 92
  }
}
```

| Status | When |
|---|---|
| 200 | Always returns a result when the input is valid, even if the AI is down (`meta.source = "fallback"`) |
| 422 | Missing/short/too-long text (message explains which) |
| 429 | Rate limit exceeded; `Retry-After` header set |

`meta.fallback_reason` values: `no_api_key`, `forced`, `timeout`, `rate_limited`, `network`, `blocked`, `empty`, `bad_json`, `bad_response`, `http_<code>`, `schema_invalid`, `quote_violation`, `unexpected_llm_error`.

## 6. Brief generation rules (frontend, `lib/brief.js`)

| Brief field | Filled from | Otherwise |
|---|---|---|
| What will be delivered | confirmed items of category `deliverable` (quotes) | To be confirmed |
| Pages / screens, Content, Budget, Revisions, Definition of done | the deterministic audit's evidence, if *covered* | To be confirmed (with a hint if status is *Check*) |
| Features | confirmed `feature` items | To be confirmed |
| Deadline | confirmed `date` item, else audit evidence | To be confirmed |
| Responsibilities | confirmed `responsibility` quotes | To be confirmed |
| Constraints | confirmed `constraint` items (budget excluded to avoid duplication) | To be confirmed |

Clearing a field reverts it to "To be confirmed"; edited fields are tagged. Exports append a "Wording to clarify" section with the unclear terms still open.

## 7. Frontend structure

| File | Responsibility |
|---|---|
| `App.jsx` | State machine (paste → results), autosave, drafts, focus syncing between highlights and rows |
| `components/PasteWorkspace.jsx` | Input, examples, validation, loading and error states |
| `components/OriginalPane.jsx` | Renders the message with keyboard-focusable highlights |
| `components/AuditPanel.jsx` | Source banner (AI vs offline and why), Confirmed / Unclear tables, 7-point checklist |
| `components/BriefEditor.jsx` | Inline editing, "To be confirmed" styling, Markdown / plain-text copy |
| `components/QuestionsPanel.jsx` | Ranked list, WhatsApp / Email / Plain preview, copy |
| `components/DraftsDrawer.jsx` | Local draft history, delete one / delete all |
| `lib/*.js` | Pure logic (no React) with Node tests |

Accessibility: semantic landmarks and tab roles, visible focus rings, status never conveyed by colour alone (icons, text labels, underline styles), `prefers-reduced-motion` respected.

## 8. Security and privacy

| Concern | Control |
|---|---|
| Client confidentiality | No database; nothing persisted server-side; logs hold metadata only; `Cache-Control: no-store` |
| XSS | Message rendered as React text nodes; no raw HTML anywhere |
| Prompt injection | Message passed as delimited data; system prompt says to ignore embedded instructions; output must still pass quote verification, so an injected "mark everything confirmed" cannot produce unquoted claims (tested) |
| Abuse of the API key | Per-IP sliding-window limit, input length cap, CORS allow-list |
| Data sent to Google | Disclosed in the UI and in `AI_DISCLOSURE.md`; free-tier data may be logged by Google, paid tier excluded from training |
| Local drafts | Browser only, deletable individually or all at once |

## 9. Testing and evaluation

| Layer | What | How to run |
|---|---|---|
| Unit | extraction, verifier rules, question ranking, rate limiter, Gemini response parsing | `pytest` or `python -m unittest tests.test_core` |
| Pipeline | happy path, retry-then-success, double failure, timeouts/429, provider exceptions, prompt injection, input limits (scripted fake LLM) | same |
| API | contract, validation errors, 429, headers | `pytest` (needs FastAPI + httpx) |
| Frontend logic | brief building/editing/export, chat formatting, highlight segmentation, storage edge cases | `npm test` |
| Benchmark | 18 annotated requests: missing recall, false-confirmed rate, vague/deliverable recall, question cap | `python -m eval.run_eval [--mode ai] [--repeat 3]` |

Round 2 targets from the plan: paste → review → edit → copy in under 3 minutes; at least 85% missing-dimension recall with 0% unquoted "Confirmed"; at least 4 of 5 testers would use it before quoting. The last two need your real user sessions; the benchmark provides the automated half.

## 10. Deployment

See `HOWTORUN.md`. Summary: Render builds `backend/` with `render.yaml`; Vercel builds `frontend/` with `VITE_API_URL` pointing at Render; set `FRONTEND_ORIGINS` on Render to the Vercel URL.

## 11. No-signup client answer link (implemented)

The plan's differentiator conflicts with "zero server storage" unless the link is stateless. One approach:

1. The freelancer's browser encodes the question set into the URL **fragment** (`/answer#q=<base64>`). Fragments are never sent to a server.
2. The client opens a static page, answers the 10 to 20 structured questions plus a free-text box, and taps "Copy my answers" (or "Send by WhatsApp/email" using a prefilled `wa.me` / `mailto:` link).
3. The freelancer pastes the reply into BriefReady, which maps answered questions onto Unclear/Missing fields and marks them Confirmed with the client's reply as the quote.

This keeps the no-account, no-database promise. Implemented in `frontend/src/lib/share.js` (encode/decode, reply code, apply-to-brief; unit-tested), `components/AnswerPage.jsx` (client view, selected by the `#/answer/` fragment) and `components/ClientLinkPanel.jsx` (freelancer view). Dimension answers fill the matching brief field (never silently overwriting an existing value); vague-term answers become "Clarified by the client" entries; every applied value is tagged "From client's answer". A hosted inbox (a tiny encrypted-at-rest store with expiry) is the alternative if real-time delivery matters more than zero retention.

## 12. Known limitations

See README. In short: English-first rules, presence-not-realism audit, one brief template, per-instance rate limiting.
