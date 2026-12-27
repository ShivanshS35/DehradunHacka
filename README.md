# HackCheck

Paste one link. Know before you register.

HackCheck reads a hackathon page and shows its key details with sources, lays out each round and prize, points out later fees and details that don't match, lists the organiser's past events, checks the dates against your exams, writes the questions worth asking, and alerts you when something changes.

![HackCheck home page](docs/home.png)

![A sample report](docs/report.png)

By Team Squirtle. Not affiliated with Unstop or Devfolio.

## Run it on your computer

You need Python 3.12 or newer and Node 22 or newer.

First time only:

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements-local.txt && .venv/bin/playwright install chromium --only-shell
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
cd frontend && npm test && npm run build
```

Set `TEST_DATABASE_URL` to an empty PostgreSQL database to run the same backend tests there. The tests erase it.

## Where things are

| File | What it does |
| --- | --- |
| `backend/app/fetch.py` | Opens links safely: public addresses only, size and time limits, follows robots.txt |
| `backend/app/readers.py` | Turns a page into facts: Unstop, Devfolio, then general rules for other sites |
| `backend/app/ai.py` | Optional: asks Gemini for details the rules missed, and keeps only answers the page's own words support. Also reads timetable pictures students choose to send |
| `backend/app/analysis.py` | Mismatches, organiser history, questions, clashes, changes |
| `backend/app/service.py` | Saves reports, records changes, creates alerts |
| `backend/app/main.py` | The web API, accounts and limits |
| `frontend/src/` | The React site |
| `frontend/src/readFile.ts` | Reads exam timetables (PDF, Excel, CSV, text, scans and photos) in the browser. Files are not uploaded, except a picture the student agrees to send to Gemini |
| `frontend/src/cleanPicture.ts` | Straightens scans and removes shadows and table lines before OCR |
| `frontend/src/examDates.ts` | Finds exam names and dates in what was read |
| `frontend/src/ocrText.ts` | Reads small print several times and lets the readings vote, using subject words and the sheet's own course-code pattern |
| `frontend/src/tables.ts` | Uses a table's drawn lines, so wrapped names and merged dates are read correctly |

## Settings

Copy `backend/.env.example` to `backend/.env`. Every setting is optional on your own computer. Never commit `.env`.

- **Database:** a local file by default. Set `DATABASE_URL` for PostgreSQL.
- **Email alerts:** fill in the `SMTP_` settings and `MAIL_FROM`. Without them, alerts appear only inside the app and password reset is off.
- **AI:** set `GEMINI_API_KEY` to have Gemini fill in details the rules miss on sites other than Unstop and Devfolio. It also reads timetable pictures on the Exams page, but each picture is sent only after the student says yes. Without the key, nothing is sent to Google. Read [Google's terms](https://ai.google.dev/gemini-api/terms) first: they limit use to adults and set rules for the free plan. Email addresses and phone numbers are removed from the page text before it is sent, where they can be recognised.
- **Re-checks:** saved events are re-read every `RECHECK_HOURS` while the backend runs. You can also run `python -m app.recheck` from a scheduler, with `RECHECK_HOURS=0`.

## Known limits

- Details are read by rules and can be wrong. Every one links to its source, so check before relying on it.
- Sites that block automated reading, such as Devpost, can't be checked. HackCheck says so and does not try to get around it.
- Organiser history covers Unstop only. Its public data does not say whether winners were announced.
- On sites other than Unstop and Devfolio, details come from simple text rules, and from Gemini if it is set up, so more of them show as "Not found".
- Reading a scan or photo can miss or misread an exam, so people confirm every date before it is added. OCR reads printed English, not handwriting. Older `.xls` files need saving as `.xlsx`.

## Put it online

The whole app runs in one Vercel project, set up in `vercel.json`: the React site, and the Python backend under `/api`. The database is PostgreSQL from Neon. Both have free plans.

1. Sign in and connect this folder to the Vercel project:

   ```bash
   npx vercel login
   ```

   ```bash
   npx vercel link
   ```

2. In the Vercel project, open **Storage**, add **Neon**, and pick the **Washington, D.C. (iad1)** region. The backend runs there too, and the two must match or every page gets slow. To use another region, change `regions` in `vercel.json` as well. This sets `DATABASE_URL` for you. Tables are created on first start.

3. Add a random secret, which lets only Vercel start the daily re-check:

   ```bash
   openssl rand -hex 24 | tr -d '\n' | npx vercel env add CRON_SECRET production
   ```

4. Try a private preview, then go live:

   ```bash
   npx vercel deploy
   ```

   ```bash
   npx vercel deploy --prod
   ```

To undo a release, open **Deployments** in Vercel and roll back to an earlier one.

What is different online:

- Saved events are re-checked **once a day**, because Vercel's free plan allows no more than that. The run starts between 1:00 and 2:00 UTC and stops after about 3 minutes. Events it didn't reach go first the next day.
- Pages that only work with a full browser can't be read. Unstop and Devfolio don't need one.
- Secure cookies, visitor addresses and the site address are set up automatically. For a custom domain, set `SITE_URL` and change the `og:image` address in `frontend/index.html`.
- AI needs `GEMINI_API_KEY`, added as an environment variable in Vercel.
- Email alerts need the `SMTP_` settings and `MAIL_FROM`, added as environment variables in Vercel.

To use another host instead, set `DATABASE_URL`, `SITE_URL`, `SECURE_COOKIES=true` and `CRON_SECRET`. Set `TRUST_PROXY=true` only if that host overwrites the `X-Forwarded-For` header.
