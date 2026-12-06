# AI / tool usage disclosure (template: edit before submitting)

| Where | Tool | What it did | Human review |
|---|---|---|---|
| Runtime analysis | Google Gemini Flash (`GEMINI_MODEL`) via REST, JSON-schema mode | Classifies a pasted client message into confirmed / unclear / missing and drafts questions | Output is validated, every quote is verified verbatim, and the freelancer reviews everything before copying |
| Planning and code scaffolding | Claude (Anthropic) | Drafted the architecture notes, backend, frontend, tests, and docs in this repository from the team's Round 1 plans | **Fill in:** who reviewed it, what you changed, and that each member can explain every component |
| Evaluation data | Claude (starter set) | Wrote the first 18 annotated gold-set cases in `backend/eval/gold_set.json` | **Fill in:** replace or validate them with real, anonymised client messages from your discovery interviews |

Privacy statement for the UI and report: the pasted text goes over HTTPS to the Gemini API; free-tier usage may be logged by Google for service improvement and abuse monitoring, paid tiers are excluded from training. BriefReady stores nothing server-side.
