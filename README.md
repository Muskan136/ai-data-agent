# AI Data Analyst Agent

Upload a CSV, get instant profiling and AutoML insights, then **chat with an LLM agent** that plans, runs safe analysis tools and shows every step it took. Full-stack app: FastAPI + SQLite backend, single-page frontend, Docker, tests and CI.

## Features
- **Accounts**: sign up / sign in, or one-click guest demo. PBKDF2 password hashing, signed session tokens, per-user data isolation
- **Dataset library**: drag-and-drop CSV upload (10 MB cap), sample dataset included, delete
- **Profiling**: missing values, duplicates, per-column distributions, correlation heatmap
- **AutoML insights**: classification or regression auto-detected, baseline vs models (cross-validated), permutation feature importance, Isolation Forest outliers, downloadable report
- **Agent chat**: Claude tool use with `describe_data`, `aggregate`, `correlations`, `detect_outliers`, `plot`, `train_model`. Charts are returned inline, full tool trace is visible, conversations are saved

## Safety
No `eval`/`exec` (typed args, validated columns, whitelisted operators) · step limit and row cap · tool errors fed back for self-correction · dataset text treated as untrusted (prompt-injection defence) · API key stays in the browser · per-user rate limit

## Run locally
```bash
pip install -r requirements.txt
uvicorn app.main:app --reload      # http://localhost:8000
```
Chat needs an Anthropic API key: paste it in the app (top right), or set `ANTHROPIC_API_KEY` on the server.

## Test
```bash
pip install -r requirements-dev.txt && pytest -q
```
Tests cover auth, isolation between users, upload validation, profiling, AutoML, and the agent loop with a scripted fake LLM (no network).

## Deploy
- **Render**: New → Blueprint → select this repo (`render.yaml` included).
- **Hugging Face Spaces**: create a Docker Space and push this repo (listens on port 7860).
- Free tiers have an ephemeral disk, so uploaded data resets on redeploy. Mount a persistent disk at `/data` for permanence.

## Stack
Python · FastAPI · SQLite · pandas · scikit-learn · Anthropic API · vanilla JS SPA + Chart.js · Docker · pytest · GitHub Actions
