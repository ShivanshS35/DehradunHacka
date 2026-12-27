# HackCheck

Paste one link. Know before you register.

HackCheck reads a hackathon page and shows its key details with sources, points out details that don't match, lists the organiser's past events, checks the dates against your exams, writes the questions worth asking, and alerts you when something changes.

By Team Squirtle. Not affiliated with Unstop or Devfolio.

## Run it on your computer

You need Python 3.12 or newer and Node 22 or newer.

First time only:

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/playwright install chromium --only-shell
```

```bash
cd frontend && npm install
```

Then start each half in its own terminal:

```bash
cd backend && .venv/bin/uvicorn app.main:app --port 8000
```

```bash
cd frontend && npm run dev
```

Open http://localhost:5173.

## Test it

```bash
cd backend && .venv/bin/python -m pytest
```

```bash
cd frontend && npm run build
```

## Where things are

| File | What it does |
| --- | --- |
| `backend/app/fetch.py` | Opens links safely: public addresses only, size and time limits, follows robots.txt |
| `backend/app/readers.py` | Turns a page into facts: Unstop, Devfolio, then general rules for other sites |
| `backend/app/ai.py` | The slot for an AI model. Nothing is connected yet |
| `backend/app/analysis.py` | Mismatches, organiser history, questions, clashes, changes |
| `backend/app/service.py` | Saves reports, records changes, creates alerts |
| `backend/app/main.py` | The web API, accounts and limits |
| `frontend/src/` | The React site |

## Settings

Copy `backend/.env.example` to `backend/.env`. Every setting is optional on your own computer. Never commit `.env`.

- **Database:** a local file by default. Set `DATABASE_URL` for PostgreSQL.
- **Email alerts:** fill in the `SMTP_` settings and `MAIL_FROM`. Without them, alerts appear only inside the app and password reset is off.
- **Re-checks:** saved events are re-read every `RECHECK_HOURS` while the backend runs. You can also run `python -m app.recheck` from a scheduler, with `RECHECK_HOURS=0`.

## Known limits

- Sites that block automated reading, such as Devpost, can't be checked. HackCheck says so and does not try to get around it.
- Organiser history covers Unstop only. Its public data does not say whether winners were announced.
- On sites other than Unstop and Devfolio, details come from simple text rules, so more of them show as "Not found".

## Before putting it online

- Host the backend somewhere that can run a browser, with one worker process (the timer and rate limits live in memory).
- Serve the site and `/api` from the same address, for example with a Vercel rewrite to the backend.
- Set `SECURE_COOKIES=true`, `SITE_URL` and `DATABASE_URL`.
- Make sure the backend sees each visitor's real IP address through the proxy (uvicorn's `--forwarded-allow-ips`), or all visitors will share one rate limit.
