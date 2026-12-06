# How to run BriefReady

Two processes: a **FastAPI** backend (port 8000) and a **React + Vite** frontend (port 5173).
The backend works **without any API key** (rule-based mode); add a Gemini key to turn on the AI mode.

## 0. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Python | 3.10+ (3.12 recommended) | `python --version` |
| Node.js | 18+ (20 recommended) | `node --version` |
| Git | any | `git --version` |

## 1. Backend

```bash
cd backend
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows (PowerShell):
#   .venv\Scripts\Activate.ps1

pip install -r requirements-dev.txt      # runtime + pytest + httpx
cp .env.example .env                     # Windows: copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

Check it:

```bash
curl http://localhost:8000/health
curl -X POST http://localhost:8000/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"Need a simple web app for tracking orders and inventory, nothing too crazy, lets get on a call sometime"}'
```

Interactive API docs: <http://localhost:8000/docs>

### Turn on the AI (Gemini) mode

1. Create a key at <https://aistudio.google.com/apikey>.
2. Put it in `backend/.env`: `GEMINI_API_KEY=your-key`.
3. Restart uvicorn, then `GET /health` should show `"ai_enabled": true`.
4. If you get `fallback_reason: "http_404"`, the model id is out of date: set `GEMINI_MODEL` to the current Flash model name shown in Google AI Studio.

Every response has `meta.source` (`ai` or `fallback`) and `meta.fallback_reason`, so you can always see which engine answered.

## 2. Frontend

Open a second terminal:

```bash
cd frontend
cp .env.example .env          # VITE_API_URL=http://localhost:8000
npm install
npm run dev
```

Open <http://localhost:5173>, click one of the example chips, then **Analyze message**.

## 3. Tests and evaluation

```bash
# backend (from backend/, venv active)
pytest -q                          # unit + pipeline + API tests
python -m unittest tests.test_core # same core tests with zero dependencies
python -m eval.run_eval -v         # gold-set benchmark, offline analyzer
python -m eval.run_eval --mode ai  # same benchmark against real Gemini (needs key)
python -m eval.run_eval --mode ai --repeat 3   # run-to-run consistency check

# frontend (from frontend/)
npm test                           # brief / chat / highlight / storage / share-link logic
npm run build                      # production build check
```

The eval exits non-zero if missing-dimension recall is below 85% or any false-confirmed claim appears.

## 4. Failure-injection checks (Round 3 reliability)

| What to simulate | How | Expected |
|---|---|---|
| No AI at all | empty `GEMINI_API_KEY` | `meta.source = "fallback"`, reason `no_api_key` |
| Force the fallback | `FORCE_FALLBACK=true` | reason `forced` |
| Bad key / wrong model | wrong `GEMINI_API_KEY` or `GEMINI_MODEL` | reason `http_400/403/404`, UI shows the offline banner |
| Timeout | `LLM_TIMEOUT_SECONDS=1` | reason `timeout` |
| Rate limit | `RATE_LIMIT_PER_MINUTE=2`, send 3 requests | HTTP 429 with `Retry-After` |
| Bad model output | covered by `tests/test_core.py` (fake LLM) | retry once, then fallback |

## 5. Deploy

**API on Render** (free tier)
1. Push the repo to GitHub, then Render > New > Blueprint > pick the repo (it reads `render.yaml`).
2. In the dashboard set `GEMINI_API_KEY` and `FRONTEND_ORIGINS` (your Vercel URL, no trailing slash).
3. Verify `https://<service>.onrender.com/health`.

**UI on Vercel**
1. Import the repo, set **Root Directory** to `frontend`.
2. Add env var `VITE_API_URL=https://<service>.onrender.com`.
3. Deploy, then add the Vercel URL to `FRONTEND_ORIGINS` on Render and redeploy the API.

The Render free tier sleeps when idle; the first request can take about a minute (the UI allows for this).

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| Browser console shows a CORS error | Add the exact frontend origin to `FRONTEND_ORIGINS` (scheme + host + port, no trailing slash) and restart the API |
| "Could not reach the analysis service" | API not running, or `VITE_API_URL` is wrong. Restart `npm run dev` after editing `.env` |
| `ModuleNotFoundError: app` | Run commands from the `backend/` folder |
| Always `fallback` although a key is set | Check `GET /health` for `ai_enabled`, and `meta.fallback_reason` on a response |
| `npm test` finds no tests | Use Node 18+; the script uses a glob (`src/lib/*.test.js`) |
