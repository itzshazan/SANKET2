# Deploying SANKET

| Part | Where | Folder |
|---|---|---|
| Website (React) | **Vercel** | `web/` |
| API (FastAPI) | **Render** | project root (`module1/`, `module2/`, `module3/`) |
| Accounts | **Supabase** | already set up, see `supabase/README.md` |

Do the steps in order: the website needs the API's address, and the API needs the website's address.

---

## 0. Before you start

**Revoke the old leaked keys.** An earlier version of `web/src/config/keys.js` had API keys written into it, and that
file is in this repository's git history (all commits up to `b65827a`). The current code does not use any of them, so
revoking them breaks nothing. In each provider's dashboard, delete or regenerate the key:
Cesium ion (access token), Google Cloud (Maps API key), NASA FIRMS (map key), TomTom (API key), AISStream (API key).
If the GitHub repository is or was public, treat them as public. Removing them from history as well needs a history
rewrite (`git filter-repo`) and a force-push; revoking is what actually protects you.

**Push the code to GitHub.** `.env`, the local database and the downloaded model are git-ignored and never uploaded.
Check with `git status` that no `.env` file is listed before you commit.

**Optional: include the past-landslide records.** `module1/data/raw/landslide/` (GSI, NASA GLC and COOLR files, about
62 MB) is git-ignored because of its size, so a server built from GitHub shows no past-landslide counts. To include it:

```bash
git add -f module1/data/raw/landslide/*.csv module1/data/raw/landslide/*.geojson
```

(`-f` adds these files despite the ignore rule. GitHub warns about the 52 MB GSI file but accepts it.)

---

## 1. API on Render

1. https://dashboard.render.com → **New** → **Web Service** → **Build and deploy from a Git repository** → pick the repository.
2. Settings:

   | Field | Value |
   |---|---|
   | Region | **Singapore** (closest to India and to the Supabase Mumbai project) |
   | Branch | `main` |
   | Root Directory | *(leave empty)* |
   | Runtime | **Python 3** |
   | Build Command | Use the command below to include Road Blockage |
   | Start Command | `OPENBLAS_NUM_THREADS=1 MALLOC_ARENA_MAX=2 uvicorn module1.api.main:app --host 0.0.0.0 --port $PORT --workers 1` |
   | Health Check Path | `/api/v1/module1/health` (under *Advanced*) |
   | Instance Type | **Free** |

3. **Environment variables** (copy the values from your local `.env`; never put them in the code):

   | Key | Value |
   |---|---|
   | `PYTHON_VERSION` | `3.14.3` (the version SANKET is tested on) |
   | `SUPABASE_URL` | from `.env` |
   | `SUPABASE_ANON_KEY` | from `.env` |
   | `SUPABASE_SERVICE_ROLE_KEY` | from `.env` (secret: server only) |
   | `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET` | from `.env` (vegetation / NDVI) |
   | `NASA_EARTHDATA_TOKEN` | from `.env`, if you have it |
   | `OPEN_METEO_API_KEY` | Optional Open-Meteo subscription key for the live forecast endpoint |
   | `SANKET_CORS_ORIGINS` | your Vercel address, added in step 3 |

4. **Create Web Service**. When it is live, open `https://<your-service>.onrender.com/api/v1/module1/health`; it
   should answer with JSON. Copy this `https://<your-service>.onrender.com` address for step 2.

**Free plan build command with Road Blockage**

```bash
pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cpu && pip install -r requirements.txt -r requirements-road-onnx.txt && python -m module3.download_weights && python -m module3.export_onnx
```

Render's build job prepares a roughly 60 MB ONNX model from the existing ADE20K weights. The
running API loads it when the first photo is submitted. Use one worker to keep a single model in
memory. The Free instance sleeps after 15 minutes idle, so the first request can be slow.
After deployment, check `/api/v1/module1/road-blockage/model` on Render for
`"available": true` and `"runtime": "onnx-int8"`. Then sign in to SANKET and analyze one of the
sample photos on Road Blockage. The compact model has its own validation results.

The free Open-Meteo forecast API has a request quota. SANKET reuses readings for the latest
completed hour and backs off after a quota response. The quota is counted per IP address, and a
cloud host's outgoing address is shared with other apps, so on Render it can run out early. Live
Monitor, Overview and the "Last N days" panel then read native three-hour ECMWF samples through [Open-Meteo on AWS Open Data](https://registry.opendata.aws/open-meteo/)
(CC BY 4.0, nearest grid cell). This keeps the longer rain windows, soil moisture, temperature and
wind available. One-hour rainfall requires the primary hourly feed. Confidence on the backup
feed uses the rain and soil model trained on aligned rain windows and soil moisture.
Its model card is returned by `/api/v1/module1/model` and the trained files ship with the repo.
If you already have an Open-Meteo subscription,
set `OPEN_METEO_API_KEY` in Render to use the dedicated forecast endpoint. During an outage the site
shows the last real readings as stale when available.

**Open-Meteo relay (free, recommended on Render).** Open-Meteo counts requests that come through a
Cloudflare Worker per Cloudflare account instead of per IP address, so a small free Worker gives SANKET
its own allowance (10,000 calls a day; SANKET uses about 2,500) with full hourly data. The Workers free
plan needs no card.

1. Sign up at https://dash.cloudflare.com (free) → **Workers & Pages** → **Create** → start from
   *Hello World* → name it `sanket-weather` → **Deploy**.
2. **Edit code** → replace everything with `deploy/cloudflare-worker/openmeteo-relay.js` → **Deploy**.
3. Make a secret key: `python -c "import secrets; print(secrets.token_urlsafe(32))"`.
   In the Worker: **Settings** → **Variables and Secrets** → **Add** → type **Secret**, name `RELAY_KEY`,
   value = that key → **Deploy**.
4. Render → your service → **Environment** → add
   `OPEN_METEO_RELAY_URL` = `https://sanket-weather.<your-subdomain>.workers.dev` (shown on the Worker page) and
   `OPEN_METEO_RELAY_KEY` = the same key → save (Render redeploys).
5. Check: opening `https://sanket-weather.<your-subdomain>.workers.dev/v1/forecast` in a browser says
   **Forbidden** (good: only SANKET has the key). On Render,
   `/api/v1/module1/districts-live` should show `"interval_hours": 1` for districts (hourly data again).

The relay forwards only Open-Meteo's forecast, archive and elevation services. Without the two Render
variables SANKET calls Open-Meteo directly, as before. An `OPEN_METEO_API_KEY` (paid) takes priority.

**Keep the API awake (free plan).** Render stops a free instance after 15 minutes without requests, and starting it
again takes about a minute. The website waits through this by itself (it shows "Starting the server · 23 s" and then
continues, no reload needed), but visitors still wait that minute. To avoid the wait, let a free uptime monitor call the
API every few minutes:

1. Sign up at https://uptimerobot.com (free) → **New monitor** → type **HTTP(s)**.
2. URL `https://<your-service>.onrender.com/api/v1/module1/health`, interval **5 minutes** (anything under 15 works).
3. Save. It also emails you if the API goes down. (https://cron-job.org works the same way.)

Render's free plan has 750 instance hours a month per workspace; one service awake all month uses about 744, so keep
only this service always on. Deploys and Render maintenance still restart it; the site waits through those too. For a
demo or judging day, the paid **Starter** instance never sleeps. Supabase's free plan pauses a project after a week with
no activity, so sign in at least once a week.

**Field reports and incidents** are stored in a SQLite file. Render's disk is wiped on every deploy and restart, so
on a plain instance they are lost. To keep them (paid instances): service → **Disks** → **Add disk**, mount path
`/var/data`, 1 GB, and add the environment variable `SANKET_DB_PATH=/var/data/sanket.db`.

---

## 2. Website on Vercel

1. https://vercel.com/new → **Import** the same GitHub repository.
2. **Root Directory**: click *Edit* → choose `web`. Framework **Vite** is detected; build command and output folder
   come from `web/vercel.json` (it also makes page links like `/login` and `/monitor` work on refresh).
3. **Environment Variables**: `VITE_API_BASE_URL` = `https://<your-service>.onrender.com` (no slash at the end).
4. **Deploy**. Your site is `https://<your-project>.vercel.app`.

`VITE_API_BASE_URL` is built into the site, so after changing it press **Redeploy** in Vercel.

---

## 3. Connect them

1. **Render** → your service → **Environment** → set `SANKET_CORS_ORIGINS` = `https://<your-project>.vercel.app`
   → save (Render redeploys). From now on only your website may call the API from a browser.
2. **Supabase** → Authentication → **URL Configuration**:
   - Site URL: `https://<your-project>.vercel.app`
   - Redirect URLs → **Add URL**: `https://<your-project>.vercel.app/**` (keep `http://localhost:5180/**` for local work)
3. **Google Cloud** → APIs & Services → Credentials → your OAuth client → **Authorized JavaScript origins** → add
   `https://<your-project>.vercel.app`. The redirect URI stays the Supabase callback. While the consent screen is in
   *Testing*, only listed test users can use Google sign-in; press **Publish app** to open it to everyone.

---

## 4. Check

- `https://<your-project>.vercel.app` loads the home page; `https://<your-project>.vercel.app/monitor` opened directly
  asks you to sign in, then shows Live Monitor (proves the page links work).
- Sign in with email and with Google; the Admin page shows **System health**.
- On the free plan, after a quiet period the site shows "Starting the server · N s" for about a minute and then
  continues by itself. Only if the server does not answer within 3 minutes does it say so, with a **Try again** button.

## Later

- Custom domain: add it in Vercel (Settings → Domains), then repeat step 3 with the new address.
- For records that survive restarts on any plan, move field reports and incidents from SQLite into the Supabase
  database the accounts already use.
